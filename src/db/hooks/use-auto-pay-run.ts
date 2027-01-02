import {
  ALL_BOOKS_SCOPE,
  autoPaySwitchedOn,
  type CivilDate,
  planAutoPay,
  RESOLUTION_FIELDS,
  type ResolutionPlan,
  type UtcMillis,
  utcMillis,
} from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient } from '../client/db-client';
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
import type { PlannedWrite } from './planned-write';
import { useReadThenWrite } from './read-then-write';
import { readResolutionOutcomes } from './resolution-landed';
import { useInstallmentPay } from './use-resolution-writes';

interface AutoPayInput {
  readonly today: CivilDate;
  readonly held?: Omit<HeldInstallments, 'waiting'>;
}

interface RunResult {
  /** Both stay zero until the check after the write has read what was stored. */
  readonly paid: number;
  readonly goalStops: number;
  readonly loans: InstallmentRun;
  readonly plans: readonly ResolutionPlan[];
  /** The plans that ended their series at a Goal. */
  readonly stopped: ReadonlySet<ResolutionPlan>;
}

/**
 * One auto-pay run for `today` (02 §4.10.7): pays what the switches allow, in one write guarded
 * in SQL, so a row paid elsewhere since the read (another tab, a retried run) is left alone and a
 * second run pays nothing twice. `paid` and `goalStops` count only what was stored; a bill the
 * guard held back, and that still waits, is planned once more in the same run. It only runs when
 * called: the caller decides when (app open, a new day, tab return), never on every tick. An
 * Installment that `held.among` names waits for a later run, and `held.hold` takes each payment
 * this one makes.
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
      const { paid, goalStops, loans } = await plans.mutateAsync(input).catch((error: unknown) => {
        // The first try may be stored although the second one failed. Not waited for.
        void refreshLedger(queryClient);
        throw error;
      });
      const done = await installments(loans);
      if (done.undos.length > 0 || done.unchecked) await refreshLedger(queryClient);
      if (done.stopped !== undefined) throw done.stopped.error;
      return { paid: paid + done.undos.length, goalStops };
    },
  });
}

/**
 * Plans the non-loan part of a run from fresh reads, as one guarded write. `only` keeps the waiting
 * rows with these ids (the second try of a run).
 */
async function planRun(
  client: ReadClient,
  { today, held }: AutoPayInput,
  now: UtcMillis,
  only?: ReadonlySet<string>,
): Promise<PlannedWrite<RunResult>> {
  const [listed, accounts, books, categories, settings] = await Promise.all([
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
  const waiting = only ? listed.filter((row) => only.has(row.id)) : listed;
  const stopped = new Set<ResolutionPlan>();
  const { plans, loans } = planAutoPay(waiting, {
    goalReached: await goalReachedCheck(
      client,
      waiting.map((row) => row.goalId),
    ),
    onGoalStop: (plan) => stopped.add(plan),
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
      paid: 0,
      goalStops: 0,
      plans,
      stopped,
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
}

/**
 * The non-loan part of a run, in one guarded write, checked after it: only stored plans count, and
 * those whose rows still wait are planned and written once more, never a third time. A write the
 * Save Tracker kept is neither checked nor tried again, as only its answer may be lost.
 * Installments are paid after it, one write each through the loan rule, only when the Upcoming
 * switch is on and dated by "Mark as paid on original day" (02 §4.10.7); `loans` carries the first
 * pass and how to ask for the next.
 */
function useAutoPayPlans(): UseMutationResult<RunResult, DbError, AutoPayInput> {
  return useReadThenWrite(planRun, LEDGER_REFRESH, async (client, input, result, tools) => {
    const outcomes = await tools.again(() => readResolutionOutcomes(client, result.plans));
    const landed = result.plans.filter((_, index) => outcomes[index] === 'landed');
    const counted = {
      ...result,
      paid: landed.length,
      goalStops: landed.filter((plan) => result.stopped.has(plan)).length,
    };
    const waits = result.plans.filter((_, index) => outcomes[index] === 'waits');
    if (waits.length === 0 || tools.plans() !== 1) return counted;
    const only = new Set<string>(waits.flatMap((plan) => plan.before.map((row) => row.id)));
    try {
      const next = await tools.again(() => planRun(client, input, utcMillis(deviceNow()), only));
      const second = await tools.write(next);
      return {
        ...counted,
        paid: counted.paid + second.paid,
        goalStops: counted.goalStops + second.goalStops,
      };
    } catch (error) {
      if (error instanceof UncheckedSaveError) return counted;
      throw error;
    }
  });
}
