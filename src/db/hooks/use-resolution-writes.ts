import {
  checkUndo,
  countUndo,
  dueDateOf,
  type Entry,
  type EntryId,
  installmentsDueFiled,
  type LoanId,
  type LoanUndo,
  loanPassSteps,
  payVerb,
  markGoalStop,
  type MoneySide,
  type ResolutionPlan,
  type ResolutionUndo,
  settleNext,
  stopAtGoal,
  type UndoRefusal,
  undoOf,
} from '@/domain';
import { DeclinedWriteError, isRetryingSave, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient, Statement } from '../client/db-client';
import { listAccounts } from '../repositories/accounts-repository';
import { entriesWithAttachments } from '../repositories/attachments-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { getEntry } from '../repositories/entries-repository';
import type { EntryEditFields } from '../repositories/entry-columns';
import { listWaitingEntries, readNextStates } from '../repositories/schedule-queries';
import {
  resolutionStatements,
  stampPlan,
  undoResolutionStatements,
} from '../repositories/schedule-statements';
import { saveKeys } from '../save/save-keys';
import { useDatabase } from './database-context';
import { goalReachedCheck } from './goal-reached-check';
import { LEDGER_REFRESH, refreshLedger } from './ledger-refresh';
import type { InstallmentResult, InstallmentRun, RunStop } from './installment-run';
import { payInstallment } from './pay-installment';
import { useReadThenWrite } from './read-then-write';

export interface ResolveInput {
  readonly plans: readonly ResolutionPlan[];
  /** What each plan writes: the editor's fields plus the resolution's, or the resolution's alone. */
  readonly fields: EntryEditFields;
  /** Installments to pay through the loan rule beside the plans (Pay all due); none when absent. */
  readonly loans?: InstallmentRun;
}

export interface ResolveResult {
  /** One per plan written, in order. */
  readonly undo: ResolutionUndo[];
  /** The status of each plan found already settled and left unwritten. */
  readonly settled: readonly ('posted' | 'skipped')[];
  /** With `loans` only: one Undo record per Installment payment written, in pay order (undo them in reverse). */
  readonly loanUndos?: readonly LoanUndo[];
  /** With `loans` only: Installments the loan rule refused (overpay, closed Account, before the Loan's start); still waiting. */
  readonly loanRefused?: number;
  /** With `loans` only: the run stopped at a payment that was saved but could not be checked. */
  readonly loanUnchecked?: boolean;
  /** With `loans` only: the run wrote something and then stopped early. */
  readonly loanStopped?: RunStop;
}

const PASS_CAP = 500;
const turns = new WeakMap<ReadClient, Promise<unknown>>();

/** Runs one at a time per database, so two runs in this page never plan the same Installment together. */
function inTurn<T>(client: ReadClient, run: () => Promise<T>): Promise<T> {
  const turn = turns.get(client) ?? Promise.resolve();
  const mine = turn.then(run, run);
  turns.set(
    client,
    mine.catch(() => undefined),
  );
  return mine;
}

/** The waiting rows a run's Installment passes read, with what says which of them are blocked. */
async function readRun(client: ReadClient, { scope, dueBy }: InstallmentRun) {
  const [waiting, accounts, books, categories] = await Promise.all([
    listWaitingEntries(client, { scope, dueBy, kinds: null, accountId: null }),
    listAccounts(client),
    listBooks(client),
    listCategories(client),
  ]);
  return { waiting, accounts, books, categories };
}

/**
 * Pays Installments through the one loan payment (`payLoan`), one per Loan per pass, oldest due
 * first, asking again until none is due (owner decision 3). Each payment is its own write, so the
 * next one reads the shortfall the last left. A refusal leaves the row waiting and counts; an
 * Installment found already paid, at the read or at the write, writes nothing and gives no Undo.
 * Each Loan is paid only in the currency and on the side of its first step (as the person
 * saw it, for a Loan in `steps`; one that only a later pass finds goes by that read):
 * once it has another one, that is one refusal, and the run leaves the whole Loan out.
 * `due` is every Installment the run will try, as last read. A payment that cannot be checked ends
 * the run, and so does an error, given in `stopped` and never thrown. The lists
 * are read again when that is said of a kept payment, and when its late check has ended.
 */
export function useInstallmentPay(): (
  run: InstallmentRun,
  due?: readonly EntryId[],
) => Promise<InstallmentResult> {
  const database = useDatabase();
  const queryClient = useQueryClient();
  return (run, dueAtStart) =>
    inTurn(database.client, async () => {
      const refresh = () => void refreshLedger(queryClient);
      // Auto-pay gives none, and must pass none: a payment held back is then not counted as unsaved.
      const { onHeldBack, onlyAsRead } = run;
      const undos: LoanUndo[] = [];
      const skip = new Set(run.skip);
      let waiting = run.held?.waiting ?? onlyAsRead?.waiting ?? [];
      const seenFirst = new Map<LoanId, MoneySide>();
      const changedLoans = new Set<string | null>();
      let refused = 0;
      let steps = run.steps;
      let due = dueAtStart ?? steps.map((step) => step.rowId);
      const tried = new Set<EntryId>();
      const stop = (error: unknown): InstallmentResult => {
        const left = due.some((id) => !tried.has(id));
        const stopped = { error, kept: isRetryingSave(error), left };
        return { undos, refused, unchecked: false, stopped };
      };
      for (let pass = 0; pass < PASS_CAP && steps.length > 0; pass += 1) {
        for (const step of steps) {
          const { rowId: paying, paidOn: date, ...rest } = step;
          if (run.held?.among(waiting).has(paying) === true) {
            tried.add(paying);
            skip.add(paying);
            refused += 1;
            continue;
          }
          const firstSeen = seenFirst.get(step.loanId) ?? step.seen;
          seenFirst.set(step.loanId, firstSeen);
          const seen = onlyAsRead ? null : firstSeen;
          // The row this step was made from: Auto-pay pays it only while it is due that day.
          const read = onlyAsRead && waiting.find((row) => row.id === paying);
          if (onlyAsRead && !read) {
            skip.add(paying);
            continue;
          }
          const asRead = read && { onlyAsRead: { dueOn: dueDateOf(read) } };
          const input = { ...rest, seen, paying, date, today: run.today, ...asRead };
          const payment = payInstallment(database, input, onHeldBack, refresh);
          const held = run.held?.hold(step.loanId, payment) ?? payment;
          const undo = await held.catch((error: unknown) => {
            if (error instanceof UncheckedSaveError) return 'unchecked' as const;
            return { error };
          });
          if (undo !== null && typeof undo === 'object' && 'error' in undo) {
            if (isRetryingSave(undo.error)) tried.add(paying);
            return stop(undo.error);
          }
          tried.add(paying);
          if (undo === 'unchecked') return { undos, refused, unchecked: true };
          if (undo === 'refused' || undo === 'loan-changed') refused += 1;
          if (undo === 'loan-changed') changedLoans.add(step.loanId);
          else if (undo === 'refused' || (undo === null && onlyAsRead)) skip.add(paying);
          else if (undo !== null) undos.push(undo);
        }
        const read = await readRun(database.client, run).catch((error: unknown) => ({ error }));
        if ('error' in read) return stop(read.error);
        const { waiting: all, ...lookups } = read;
        waiting = all.filter((row) => !changedLoans.has(row.loanId));
        const ctx = { ...run, ...lookups, skip };
        steps = loanPassSteps(waiting, ctx);
        due = installmentsDueFiled(waiting, ctx).map((row) => row.id);
      }
      return { undos, refused, unchecked: false };
    });
}

type Stored = (Entry | null)[];

const storedRows = (client: ReadClient, ids: readonly Entry['id'][]): Promise<Stored> =>
  Promise.all(ids.map((id) => getEntry(client, id)));

/**
 * Pays or skips each plan in one write. A plan whose source row is no longer waiting is dropped
 * and reported in `settled`; SQL guards the same rule again, so a row settled between the read and
 * the write is left alone too. A payment into a filed period asks first, once, for the plans and
 * the Installments of the run together. A run that stops after writing some of it ends normally,
 * with `loanStopped`; one that stops before throws its error.
 */
export function useResolve(): UseMutationResult<ResolveResult, DbError, ResolveInput> {
  const plans = useResolvePlans();
  const installments = useInstallmentPay();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ResolveInput) => {
      const { due, ...written } = await plans.mutateAsync(input);
      if (input.loans === undefined) return written;
      const loans = await installments(input.loans, due);
      const { undos: loanUndos, refused: loanRefused, unchecked: loanUnchecked, stopped } = loans;
      if (stopped !== undefined) {
        const wrote = written.undo.length + loanUndos.length > 0;
        if (!wrote || stopped.error instanceof DeclinedWriteError) throw stopped.error;
      }
      await refreshLedger(queryClient);
      const result = { ...written, loanUndos, loanRefused, loanUnchecked };
      return stopped === undefined ? result : { ...result, loanStopped: stopped };
    },
  });
}

function useResolvePlans(): UseMutationResult<
  Pick<ResolveResult, 'undo' | 'settled'> & { readonly due: readonly EntryId[] },
  DbError,
  ResolveInput
> {
  return useReadThenWrite(async (client, { plans, fields, loans }: ResolveInput, now) => {
    const undo: ResolutionUndo[] = [];
    const settled: ('posted' | 'skipped')[] = [];
    const written: ResolutionPlan[] = [];
    const reached = await goalReachedCheck(
      client,
      plans.map((plan) => plan.before[0]?.goalId ?? null),
    );
    const states = await readNextStates(
      client,
      plans.flatMap((plan) => plan.before.map((row) => row.id)),
    );
    for (const given of plans) {
      const stored = await storedRows(
        client,
        given.before.map((row) => row.id),
      );
      const done = stored.find((row) => row !== null && row.status !== 'scheduled');
      if (done?.status === 'posted' || done?.status === 'skipped') settled.push(done.status);
      const waiting = stored.filter((row): row is Entry => row?.status === 'scheduled');
      if (waiting.length !== stored.length) continue;
      // Undo puts back the rows as stored, not the editor's edited copies the plan was made from.
      // Fitted first, so a next row that is left out never counts as a stop by the Goal.
      const fitted = settleNext(stampPlan({ ...given, before: waiting }, now), states);
      const plan = stopAtGoal(fitted, reached);
      written.push(plan);
      undo.push(markGoalStop(undoOf(plan), fitted, plan));
    }
    const run = loans === undefined ? null : await readRun(client, loans);
    const due = loans && run ? installmentsDueFiled(run.waiting, { ...loans, ...run }) : [];
    const before = [...written.flatMap((plan) => plan.before), ...(run?.waiting ?? [])];
    const after = [...written.flatMap((plan) => plan.rows), ...due];
    // The rows of the run decide the verb. A Skip never asks.
    const total = written.length + due.length;
    const verb = payVerb(total, after[0]?.direction);
    const pays = after.some((row) => row.status === 'posted');
    return {
      key: saveKeys.resolution(written.flatMap((plan) => plan.before.map((row) => row.id))),
      statements: written.flatMap((plan) => resolutionStatements(plan, fields)),
      result: { undo, settled, due: due.map((row) => row.id) },
      ...(pays ? { filed: { verb, before, after, total } } : {}),
    };
  }, LEDGER_REFRESH);
}

/**
 * Takes resolutions back: each is checked against the rows as they are now (`checkUndo`), and the
 * ones that pass are written, all or nothing each, only while SQL still finds them unchanged.
 * The result counts what was undone and what was refused, by reason.
 */
export function useUndoResolution(): UseMutationResult<
  ReturnType<typeof countUndo>,
  DbError,
  readonly ResolutionUndo[]
> {
  return useReadThenWrite(async (client, undos: readonly ResolutionUndo[], now) => {
    const accounts = await listAccounts(client);
    const refusals: (UndoRefusal | null)[] = [];
    const statements: Statement[] = [];
    for (const undo of undos) {
      const current = await storedRows(client, [
        ...undo.written.map((row) => row.id),
        ...undo.next.map((row) => row.id),
      ]);
      const linked = await entriesWithAttachments(
        client,
        undo.next.map((row) => row.id),
      );
      const refusal = checkUndo(undo, current, { accounts, nextHasLinks: linked.size > 0 });
      refusals.push(refusal);
      if (refusal === null) statements.push(...undoResolutionStatements(undo, now));
    }
    return {
      key: saveKeys.resolution(
        undos.flatMap((undo) => [...undo.written, ...undo.next].map((row) => row.id)),
      ),
      statements,
      result: countUndo(refusals),
    };
  }, LEDGER_REFRESH);
}
