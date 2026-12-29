import {
  type Entry,
  type LoanId,
  type LoanUndo,
  type LoanUndoRefusal,
  type UtcMillis,
  utcMillis,
} from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient } from '../client/db-client';
import {
  type LoanActionEnv,
  type LoanActionOutcome,
  type LoanActionRefusal,
  payLoan,
  type PayLoanInput,
} from '../repositories/loan-actions-repository';
import { undoLanded, undoLoanAction } from '../repositories/loan-undo-repository';
import { type SaveKey, saveKeys } from '../save/save-keys';
import { LEDGER_REFRESH } from './ledger-refresh';
import { loanActionEnv } from './loan-action-env';
import type { PlannedWrite } from './planned-write';
import { landedAs, landedPayments, planIfNotLanded } from './plan-if-not-landed';
import { type AfterWriteTools, useReadThenWrite, type writeThenCheck } from './read-then-write';

/**
 * Every Loan action moves Entries, so it refreshes what an Entry write refreshes: Entry lists, the
 * Loan's own Entries, Account balances and every Loan read (all under `LEDGER_REFRESH`).
 */
const REFRESH = LEDGER_REFRESH;

/** `done`: written in one transaction; `undo` is what the toast's Undo hands back. `refused`: nothing was written. */
export type LoanActionResult =
  | {
      readonly kind: 'done';
      readonly undo: LoanUndo;
      readonly settled: boolean;
      /** The rows it made, as written. */
      readonly created: readonly Entry[];
      /** Only while this very payment is being checked: `landedPayments` before its first plan. */
      readonly landedBefore?: number;
      /** `paidMarker` of its plan, for the check of a payment of an Installment. */
      readonly paidMarker?: string | undefined;
    }
  | { readonly kind: 'refused'; readonly reason: LoanActionRefusal };

/** A payment that is known not to be written, and never will be: the person looks before recording it again. */
interface NotRecorded {
  readonly kind: 'refused';
  readonly reason: 'not-recorded';
}

/** What a payment that was waited for came to. */
export type PaymentResult = LoanActionResult | NotRecorded;

/**
 * What became of a payment the Save Tracker kept. `unchecked`: the check of it has failed three
 * times and goes on. `not-recorded`: it was found not written after that, or after its
 * last plan (`planIfNotLanded`), and never will be.
 */
export type LatePayment =
  LoanActionResult | { readonly kind: 'unchecked' } | { readonly kind: 'not-recorded' };

/** One key per action: a second payment must not replace a first one still waiting to save. */
export const ownKey = (): SaveKey => saveKeys.loanAction(newId());

type PlannedAction<Output> = PlannedWrite<Output> & { readonly created: readonly Entry[] };

const NOT_RECORDED: NotRecorded = { kind: 'refused', reason: 'not-recorded' };

/**
 * Reads and plans one Loan action with the domain rules; `created` are its new Posted rows. A
 * refusal has nothing to write. `not-recorded`: its Installment is gone with no proof that it was
 * paid, or the Loan has another currency or side than the person saw.
 */
export function planLoanAction<Input>(
  run: (client: ReadClient, input: Input, env: LoanActionEnv) => Promise<LoanActionOutcome>,
  keyOf: (input: Input) => SaveKey = ownKey,
) {
  return async (
    client: ReadClient,
    input: Input,
    now: UtcMillis,
  ): Promise<PlannedAction<PaymentResult>> => {
    const outcome = await run(client, input, loanActionEnv(now));
    const key = keyOf(input);
    if (!outcome.ok) {
      return {
        key,
        statements: [],
        result: { kind: 'refused', reason: outcome.error },
        created: [],
      };
    }
    const { statements, undo, settles, created, paidMarker, notRecorded } = outcome.value;
    const done = { kind: 'done', undo, settled: settles, created, paidMarker } as const;
    return { key, statements, result: notRecorded ? NOT_RECORDED : done, created };
  };
}

/** The after-write of a guarded action: what it came to, or its next plan written the same way. */
export const landOrPlanAgain =
  <Input extends { readonly loanId: LoanId }>(
    plan: (
      client: ReadClient,
      input: Input,
      now: UtcMillis,
    ) => Promise<PlannedAction<PaymentResult>>,
    ifNotLanded: typeof planIfNotLanded,
  ) =>
  async (
    client: ReadClient,
    input: Input,
    result: PaymentResult,
    tools: AfterWriteTools<PaymentResult>,
  ): Promise<PaymentResult> => {
    if (result.kind === 'refused') return result;
    const { landedBefore = 0, paidMarker, ...done } = result;
    // This plan has the money of the first one: one that differs is never written.
    const first = { created: done.created, loanId: input.loanId, landedBefore, paidMarker };
    const next = await ifNotLanded(client, done.undo, first, tools, () =>
      plan(client, input, utcMillis(deviceNow())),
    );
    if (next === null) return done;
    if (next === 'not-recorded') return NOT_RECORDED;
    const { result: planned, created } = next;
    if (planned.kind === 'refused' || created.length === 0) return tools.write(next);
    return tools.write({ ...next, result: { ...planned, landedBefore } });
  };

/** Hears what became of a kept action; `saidUnchecked`: it heard `unchecked` of this very one before. */
export type OnLate = (result: LatePayment, saidUnchecked: boolean) => void;

/** `onLate` and `onUnchecked` of a kept action. Always given: it must plan again even when nobody listens. */
export const lateHearers = (onLate?: OnLate) =>
  [
    (result: PaymentResult, saidUnchecked: boolean) =>
      onLate?.(
        result.kind === 'refused' && result.reason === 'not-recorded'
          ? { kind: 'not-recorded' }
          : { ...result },
        saidUnchecked,
      ),
    () => onLate?.({ kind: 'unchecked' }, false),
  ] as const;

const planPay = planLoanAction<PayLoanInput>(payLoan);

/** `first` of `landOrPlanAgain` holds the rows of the plan that was just written. */
const planPayIfNotLanded: typeof planIfNotLanded = (client, undo, first, tools, plan) =>
  planIfNotLanded(client, undo, first, tools, plan, landedAs(first.paidMarker));

/**
 * Collect or Pay: records a payment on a Loan (stories 82 to 84). When the Loan changed meanwhile,
 * it is planned again on the Loan as it is now, with the amount the person said. When its
 * Installment was paid, an exact payment then writes nothing and its Undo is empty (`not-recorded`
 * when it is gone and nothing proves that it was paid); Record payment
 * takes the next waiting one, so no payment is lost. Both are refused once the Loan is gone, and
 * `not-recorded` when it has another currency or side than `seen`.
 * `onLate` hears what became of a payment the Save Tracker kept, once it was tried again, and once
 * when the check of it keeps failing; after that it is never planned again. `writeWith`: only for
 * `usePayLoanUntilChecked`.
 */
export const usePayLoan = (
  onLate?: (result: LatePayment) => void,
  writeWith?: typeof writeThenCheck<PayLoanInput, PaymentResult>,
) => {
  const [late, unchecked] = lateHearers(onLate);
  return useReadThenWrite<PayLoanInput, PaymentResult>(
    async (client, input, now) => {
      const landedBefore = landedPayments(client, input.loanId);
      const { created, ...plan } = await planPay(client, input, now);
      // One that found its Installment already paid creates nothing, so there is none to ask about.
      if (created.length === 0) return plan;
      return {
        ...plan,
        result: { ...plan.result, landedBefore },
        filed: { verb: 'save', before: [], after: created, total: created.length },
      };
    },
    REFRESH,
    landOrPlanAgain(planPay, planPayIfNotLanded),
    late,
    unchecked,
    writeWith,
  );
};

/** `done`, or the plain reason the Undo cannot happen (stories 88, 89). */
export type LoanUndoResult =
  | {
      readonly kind: 'done';
      /** Only while this very Undo is being checked: the group of its Delete Markers. */
      readonly groupId?: string;
    }
  | { readonly kind: 'refused'; readonly reason: LoanUndoRefusal };

/** What became of an Undo the Save Tracker kept. `unchecked`: the check of it has failed three times. */
export type LateLoanUndo = LoanUndoResult | { readonly kind: 'unchecked' };

/**
 * Undoes the action an `undo` record came from; refuses when it was undone already or a row
 * changed, also when that happened before the write. It is never planned again: what the person
 * wanted back is no longer what they saw. `onLate` hears what became of one the Save Tracker kept.
 */
export function useUndoLoanAction(
  onLate?: (result: LateLoanUndo) => void,
): UseMutationResult<LoanUndoResult, DbError, LoanUndo> {
  return useReadThenWrite<LoanUndo, LoanUndoResult>(
    async (client, undo, now) => {
      const key = saveKeys.loanAction(newId());
      const groupId = newId();
      const plan = await undoLoanAction(client, undo, groupId, now);
      return plan.ok
        ? { key, statements: plan.value, result: { kind: 'done', groupId } }
        : { key, statements: [], result: { kind: 'refused', reason: plan.error } };
    },
    REFRESH,
    async (client, undo, result, { again, notWritten }) => {
      if (result.kind === 'refused') return result;
      const { groupId = '' } = result;
      if (await again(() => undoLanded(client, undo, groupId))) return { kind: 'done' };
      const why = await again(() =>
        undoLoanAction(client, undo, newId(), utcMillis(deviceNow())).catch((error: unknown) => {
          // Not known why: it counts as not saved until it is.
          notWritten();
          throw error;
        }),
      );
      const reason = why.ok ? 'changed' : why.error;
      // Undone already is what the person wanted, so nothing is missing.
      if (reason !== 'already-undone') notWritten();
      return { kind: 'refused', reason };
    },
    // Always given: a kept Undo that was held back must count as not saved even when nobody listens.
    (result) => onLate?.(result),
    () => onLate?.({ kind: 'unchecked' }),
  );
}
