import {
  ALL_BOOKS_SCOPE,
  autoPaySwitchedOn,
  type CivilDate,
  planAutoPay,
  RESOLUTION_FIELDS,
} from '@/domain';
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { listWaitingEntries, readNextStates } from '../repositories/schedule-queries';
import { resolutionStatements } from '../repositories/schedule-statements';
import { getAutoPaySettings } from '../repositories/settings-repository';
import { markAutoPaid } from '../repositories/sync-state-repository';
import { saveKeys } from '../save/save-keys';
import { goalReachedCheck } from './goal-reached-check';
import type { HeldInstallments, InstallmentRun } from './installment-run';
import { LEDGER_REFRESH, refreshLedger } from './ledger-refresh';
import { newEntryId } from './new-entry-id';
import { useReadThenWrite } from './read-then-write';
import { useInstallmentPay } from './use-resolution-writes';

interface AutoPayInput {
  readonly today: CivilDate;
  readonly held?: Omit<HeldInstallments, 'waiting'>;
}

/**
 * One auto-pay run for `today` (02 §4.10.7): pays what the switches allow, in one write guarded
 * in SQL, so a row paid elsewhere since the read (another tab, a retried run) is left alone and a
 * second run pays nothing twice. It only runs when called: the caller decides when (app open,
 * a new day, tab return), never on every tick. An Installment that `held.among` names waits for a
 * later run, and `held.hold` takes each payment this one makes.
 */
export function useAutoPayRun(): UseMutationResult<
  { paid: number; goalStops: number },
  DbError,
  AutoPayInput
> {
  const plans = useAutoPayPlans();
  const installments = useInstallmentPay();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AutoPayInput) => {
      const { paid, goalStops, loans } = await plans.mutateAsync(input);
      const done = await installments(loans);
      if (done.undos.length > 0 || done.unchecked) await refreshLedger(queryClient);
      if (done.stopped !== undefined) throw done.stopped.error;
      return { paid: paid + done.undos.length, goalStops };
    },
  });
}

/**
 * The non-loan part of a run, in one guarded write. Installments are paid after it, one write each
 * through the loan rule, only when the Upcoming switch is on and dated by "Mark as paid on
 * original day" (02 §4.10.7); `loans` carries the first pass and how to ask for the next.
 */
function useAutoPayPlans(): UseMutationResult<
  { paid: number; goalStops: number; loans: InstallmentRun },
  DbError,
  AutoPayInput
> {
  return useReadThenWrite(async (client, { today, held }: AutoPayInput, now) => {
    const [waiting, accounts, books, categories, settings] = await Promise.all([
      listWaitingEntries(client, {
        scope: ALL_BOOKS_SCOPE,
        dueBy: today,
        kinds: null,
        accountId: null,
      }),
      listAccounts(client),
      listBooks(client),
      listCategories(client),
      getAutoPaySettings(client),
    ]);
    const { plans, loans, paid, goalStops } = planAutoPay(waiting, {
      goalReached: await goalReachedCheck(
        client,
        waiting.map((row) => row.goalId),
      ),
      settings,
      today,
      accounts,
      books,
      categories,
      fallbackId: newEntryId,
      now,
      states: await readNextStates(
        client,
        waiting.map((row) => row.id),
      ),
    });
    return {
      key: saveKeys.autoPay(today),
      statements: markAutoPaid(
        plans.flatMap((plan) =>
          resolutionStatements(plan, RESOLUTION_FIELDS, { onlyIfDueAsRead: true }),
        ),
        plans.flatMap((plan) => [...plan.rows, ...plan.next]),
      ),
      result: {
        paid,
        goalStops,
        loans: {
          steps: loans,
          ...(held ? { held: { ...held, waiting } } : {}),
          today,
          scope: ALL_BOOKS_SCOPE,
          dueBy: today,
          originalDay: settings.originalDay,
          onlyAsRead: { waiting },
          eligible: (kind) => autoPaySwitchedOn(settings, kind),
        },
      },
    };
  }, LEDGER_REFRESH);
}
