import type { LoanActionRefusal, LoanUndo, LoanUndoRefusal } from '@/domain';
import { loanUndoRefusedText } from '@/domain';
import {
  lateRefusalText,
  LOAN_UNCHECKED_TEXT,
  LOAN_UNDO_FAILED_TEXT,
  PAYMENT_ALREADY_PAID_TEXT,
  PAYMENT_FAILED_TEXT,
  PAYMENT_NOT_RECORDED_TEXT,
  PAYMENT_RECORDED_TEXT,
  PAYMENT_UNCHECKED_TEXT,
  refusalText,
} from '@/domain/loans/loan-pay-text';
import { toastIfNotKept, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { showUndoToast } from '@/shared/lib/undo-toast';
import { toast } from 'sonner';

/** What one Loan payment came to: written, with the Undo record, or refused with nothing written. */
export type PaymentOutcome =
  | { readonly kind: 'done'; readonly undo: LoanUndo }
  | { readonly kind: 'refused'; readonly reason: LoanActionRefusal | 'not-recorded' };

type UndoOutcome =
  { readonly kind: 'done' } | { readonly kind: 'refused'; readonly reason: LoanUndoRefusal };

/** An Undo of a Loan payment: `done`, or the plain reason it cannot happen. */
export type PaymentUndo = (undo: LoanUndo) => Promise<UndoOutcome>;

/** What a kept payment came to when its check failed three times, and when that check answered later. */
type LateCheck = 'unchecked' | 'not-recorded';

/** Why a payment was not written; null: it was paid meanwhile. */
export type HeldBack = LoanActionRefusal | LateCheck | null;

/**
 * What became of a payment the Save Tracker kept: one that was written late stays quiet; one that
 * was not recorded says why; one that cannot be checked says so. What was left on the Loan at the press is out of date, so it is not said.
 */
export function announceLatePayment(
  outcome: PaymentOutcome | { kind: 'unchecked' } | { kind: 'not-recorded' },
): void {
  if (outcome.kind === 'unchecked' || outcome.kind === 'not-recorded')
    announceHeldBack(outcome.kind);
  else if (outcome.kind === 'refused') announceHeldBack(outcome.reason);
  else if (outcome.undo.created.length === 0) announceHeldBack(null);
}

/**
 * What became of an Undo of a Loan action the Save Tracker kept: one that was done late stays
 * quiet; one that was refused says why; one that cannot be checked says so.
 */
export function announceLateUndo(outcome: UndoOutcome | { readonly kind: 'unchecked' }): void {
  if (outcome.kind === 'unchecked') toast.error(LOAN_UNCHECKED_TEXT);
  else if (outcome.kind === 'refused') toast(loanUndoRefusedText(outcome.reason));
}

/** Says that a payment was sent but could not be checked, so nobody records it again unseen. */
export function announceUncheckedPayment(): void {
  toast.error(PAYMENT_UNCHECKED_TEXT);
}

/** A payment that ended in an error: `failed` is only for one that surely changed nothing. */
export function announcePaymentError(error: unknown, failed: string): void {
  if (error instanceof UncheckedSaveError) announceUncheckedPayment();
  else toastIfNotKept(error, failed);
}

/**
 * A payment of a run that was not written: `refused` says why, null when it was paid meanwhile.
 * `unchecked`: a kept one was saved, but could not be checked. `not-recorded`: found so after that.
 */
export function announceHeldBack(refused: HeldBack): void {
  if (refused === 'unchecked') announceUncheckedPayment();
  else if (refused === 'not-recorded') toast(PAYMENT_NOT_RECORDED_TEXT);
  else toast(refused === null ? PAYMENT_ALREADY_PAID_TEXT : lateRefusalText(refused));
}

/**
 * Says what a Scheduled or editor payment on a Loan row did (story 113). A refusal says why and
 * leaves the row Scheduled. A written payment says "Payment recorded" with the loan Undo (the Loan page's words, `useLoanUndoToast`). A
 * payment that wrote nothing (the row was paid meanwhile) says so, with no Undo. Import by this path, not
 * the barrel, so it stays out of the main chunk.
 */
export function announceLoanPayment(
  outcome: PaymentOutcome,
  left: string | null,
  undoPayment: PaymentUndo,
): void {
  if (outcome.kind === 'refused') {
    toast(refusalText({ failed: PAYMENT_FAILED_TEXT }, outcome.reason, left));
    return;
  }
  const { undo } = outcome;
  if (undo.created.length === 0) {
    toast(PAYMENT_ALREADY_PAID_TEXT);
    return;
  }
  showUndoToast(PAYMENT_RECORDED_TEXT, {
    failedMessage: LOAN_UNDO_FAILED_TEXT,
    uncheckedMessage: LOAN_UNCHECKED_TEXT,
    undo: async () => {
      const done = await undoPayment(undo);
      if (done.kind === 'refused') toast(loanUndoRefusedText(done.reason));
    },
  });
}
