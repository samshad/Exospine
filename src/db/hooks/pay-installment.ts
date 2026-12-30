import { type LoanActionRefusal, type LoanUndo, utcMillis } from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';

import {
  type LoanActionDone,
  payLoan,
  type PayLoanInput,
} from '../repositories/loan-actions-repository';
import { markAutoPaid } from '../repositories/sync-state-repository';
import type { AfterStep } from '../save/after-steps';
import { saveKeys } from '../save/save-keys';
import { saveThroughTracker } from '../save/save-write';
import type { Database } from '../startup/start-database';
import { loanActionEnv } from './loan-action-env';
import { landedAs, landedPayments, planIfNotLanded } from './plan-if-not-landed';
import { type ReadAgain, readThreeTimes, readUntilAnswered } from './read-again';

/**
 * Hears of an Installment payment that was not written: null when the Installment was paid
 * meanwhile, or why a kept one was refused when it was tried again (its Loan is gone). `unchecked`:
 * a kept one was saved, but the check of it has failed three times. `not-recorded`: after that, it
 * was found not written, or its Installment is gone and nothing proves that it was paid, or its
 * Loan has another currency or side than was seen.
 */
export type OnHeldBack = (refused: LoanActionRefusal | 'unchecked' | 'not-recorded' | null) => void;

/**
 * How one payment ended: written, why not, `gone`: its Installment is no longer there to pay, or
 * `loanChanged`: its Loan has another currency or side than was seen.
 */
type Settled =
  | { readonly undo: LoanUndo }
  | { readonly refused: LoanActionRefusal | 'not-recorded' }
  | { readonly gone: 'not-recorded' | null }
  | { readonly loanChanged: true };

/** Why a plan has nothing to write. `gone` is what is said of it: paid meanwhile (null), or nothing proves that it was. */
const unwritten = ({ notRecorded }: LoanActionDone) =>
  notRecorded === 'loan-changed'
    ? ({ loanChanged: true } as const)
    : ({ gone: notRecorded === 'gone' ? 'not-recorded' : null } as const);

/** What `onHeldBack` hears of a payment that was not written. */
const heldBackAs = (end: Exclude<Settled, { readonly undo: LoanUndo }>) => {
  if ('gone' in end) return end.gone;
  return 'loanChanged' in end ? 'not-recorded' : end.refused;
};

/**
 * What a payment writes. Auto-pay's own is marked when it changes no other Installment: a merge
 * can then take it back without leaving another Installment wrong.
 */
const statementsOf = ({ statements, created, undo }: LoanActionDone, auto: boolean) =>
  auto && created.length === 1 && undo.changed.length === 0 && undo.removed.length <= 1
    ? markAutoPaid(statements, created)
    : statements;

/**
 * One Installment payment of a run, as its own write: its Undo record, `refused` by the loan rule
 * or because its Loan kept changing (with no `seen`, also when that got another currency or side), or null when the Installment was paid meanwhile, at the read or at the write. `onHeldBack` hears
 * of the last, also when the Save Tracker kept the write and it was held back later; without it
 * (Auto-pay) such a payment is not counted as unsaved either. Throws `UncheckedSaveError` when it
 * was saved but could not be checked. `loan-changed`: the Loan has another currency or side than
 * `seen`, so no other Installment of it may be paid by this press either. `refresh` reads the
 * lists again for a kept payment: when its check has failed three times, so the person can look, and when the check has ended, however.
 */
export async function payInstallment(
  { client, tracker }: Pick<Database, 'client' | 'tracker'>,
  input: Omit<PayLoanInput, 'exact'>,
  onHeldBack?: OnHeldBack,
  refresh?: () => void,
): Promise<LoanUndo | 'refused' | 'loan-changed' | null> {
  // Only Auto-pay, where no person pressed, asks for the payment as read.
  const stamp = input.onlyAsRead ? 'after-source' : 'now';
  // Each plan has its own time; the payment's id is its Installment's (`paymentIdOf`).
  const plan = () =>
    payLoan(client, { ...input, exact: true }, loanActionEnv(utcMillis(deviceNow()), stamp));
  const landedBefore = landedPayments(client, input.loanId);
  const first = await plan();
  if (!first.ok) return 'refused';
  if (first.value.statements.length === 0) {
    const end = unwritten(first.value);
    onHeldBack?.(heldBackAs(end));
    return 'gone' in end ? null : 'loan-changed';
  }
  const pressed = { created: first.value.created, loanId: input.loanId, landedBefore };
  let told = false;
  let plans = 0;
  const tellOnce = () => {
    if (told) return;
    told = true;
    refresh?.();
    onHeldBack?.('unchecked');
  };
  /** Its Undo record when it was written; held back, it is planned and written again on the Loan as it is now. */
  const settle = async (
    { undo, paidMarker }: LoanActionDone,
    step: AfterStep,
    again: ReadAgain,
  ): Promise<Settled> => {
    const notWritten = () => {
      if (onHeldBack) step.notWritten();
    };
    const tools = { again, notWritten, saidUnchecked: () => told, plans: () => plans };
    const planNext = async () => {
      const outcome = await plan();
      return { outcome, created: outcome.ok ? outcome.value.created : [] };
    };
    const planned = await planIfNotLanded(
      client,
      undo,
      pressed,
      tools,
      planNext,
      landedAs(paidMarker),
    );
    if (planned === null) return { undo };
    if (planned === 'not-recorded') return { refused: planned };
    const next = planned.outcome;
    if (!next.ok) return { refused: next.error };
    if (next.value.statements.length === 0) return unwritten(next.value);
    return write(next.value, step, again);
  };
  const write = async (
    done: LoanActionDone,
    step: AfterStep,
    again: ReadAgain,
  ): Promise<Settled> => {
    plans += 1;
    const late = async (now: AfterStep) => {
      const end = await settle(done, now, readUntilAnswered(now, tellOnce)).finally(() =>
        refresh?.(),
      );
      if (!('undo' in end)) onHeldBack?.(heldBackAs(end));
    };
    const key = saveKeys.loanAction(newId());
    const statements = statementsOf(done, stamp === 'after-source');
    await saveThroughTracker(tracker, key, statements, late, step);
    return settle(done, step, again);
  };
  return tracker.after(async (step) => {
    const end = await write(first.value, step, readThreeTimes(step));
    if ('undo' in end) return end.undo;
    if (!('refused' in end)) {
      onHeldBack?.(heldBackAs(end));
      return 'gone' in end ? null : 'loan-changed';
    }
    // Every other refusal is counted by the run, which tells the person.
    if (end.refused === 'not-recorded') onHeldBack?.(end.refused);
    return 'refused';
  });
}
