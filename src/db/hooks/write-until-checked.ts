import {
  lateRefusalText,
  PAYMENT_ALREADY_PAID_TEXT,
  PAYMENT_NOT_RECORDED_TEXT,
} from '@/domain/loans/loan-pay-text';
import { RefusedSaveError } from '@/shared/lib/refused-save';
import { isRetryingSave, RetryingSaveError, UncheckedSaveError } from '@/shared/lib/retrying-save';

import { type CheckSteps, writeThenCheck } from './read-then-write';
import { type PaymentResult, usePayLoan } from './use-loan-actions';

/**
 * A payment the Save Tracker kept. Its `settled` answers only after the check: true only when the
 * payment was written, and else `whyNot` has the reason. Its `unchecked` resolves when that check
 * keeps failing.
 */
export class KeptPaymentError extends RetryingSaveError {
  /** Asked once `settled` answered: what it came to; null when no check of it ended. */
  readonly end: () => PaymentResult | null;
  constructor(
    settled: Promise<boolean>,
    whyNot: () => string | null,
    unchecked: Promise<void>,
    end: () => PaymentResult | null,
  ) {
    super(settled, whyNot, unchecked);
    this.end = end;
  }
}

/** Why a new payment was not recorded, as the person reads it later. */
export const whyNotRecorded = (reason: Parameters<typeof lateRefusalText>[0] | 'not-recorded') =>
  reason === 'not-recorded' ? PAYMENT_NOT_RECORDED_TEXT : lateRefusalText(reason);

/** One write on its way. */
interface Sent {
  /** The check of the latest write, from its start until `stands` took it. */
  check: Promise<PaymentResult> | undefined;
  end: PaymentResult | null;
  /** Why a kept one was not written, once `stands` gave false; null: nothing here knows. */
  whyNot: string | null;
}

/**
 * Whether a kept write was written, known only once its check has ended. The Save Tracker starts
 * that check before it answers `settled`: with none, a newer copy of the same change took the place
 * of this one. A check that writes again can be kept again.
 */
async function stands(
  sent: Sent,
  kept: RetryingSaveError,
  why: (end: PaymentResult) => string | null,
  unchecked: () => void,
): Promise<boolean> {
  if (!(await kept.settled)) return false;
  const ends = sent.check;
  sent.check = undefined;
  if (ends === undefined) return false;
  try {
    sent.end = await ends;
    sent.whyNot = why(sent.end);
    return sent.whyNot === null;
  } catch (error) {
    if (isRetryingSave(error)) return stands(sent, error, why, unchecked);
    if (error instanceof UncheckedSaveError) unchecked();
    // Its next plan broke a rule of the storage: no lasting message tells of that one.
    if (error instanceof RefusedSaveError) sent.whyNot = error.reason;
    return false;
  }
}

/**
 * `writeThenCheck` for somebody who waits for a kept write: that one throws `KeptPaymentError`.
 * `why` gives the reason of an end in which the payment was not written, and null for any other.
 */
export const writeUntilChecked =
  (why: (end: PaymentResult) => string | null) =>
  async <Input>(
    database: Parameters<typeof writeThenCheck>[0],
    input: Input,
    planned: Parameters<typeof writeThenCheck<Input, PaymentResult>>[2],
    { refresh, afterWrite }: Pick<CheckSteps<Input, PaymentResult>, 'refresh' | 'afterWrite'>,
  ): Promise<PaymentResult> => {
    const sent: Sent = { check: undefined, end: null, whyNot: null };
    let tellUnchecked: () => void = () => undefined;
    const unchecked = new Promise<void>((resolve) => {
      tellUnchecked = resolve;
    });
    try {
      return await writeThenCheck<Input, PaymentResult>(database, input, planned, {
        refresh,
        afterWrite: afterWrite && ((...step) => (sent.check = afterWrite(...step))),
        // Always given: a kept one is checked and planned again only then. `stands` tells the end.
        onLate: () => undefined,
        onUnchecked: tellUnchecked,
      });
    } catch (error) {
      if (!isRetryingSave(error)) throw error;
      const settled = stands(sent, error, why, tellUnchecked);
      throw new KeptPaymentError(
        settled,
        () => sent.whyNot,
        unchecked,
        () => sent.end,
      );
    }
  };

const writePayment = writeUntilChecked((end) => {
  if (end.kind === 'refused') return whyNotRecorded(end.reason);
  // It found its Installment paid already, so it wrote nothing.
  return end.undo.created.length === 0 ? PAYMENT_ALREADY_PAID_TEXT : null;
});

/** `usePayLoan` for the Entry editor, which waits for a kept payment (`KeptPaymentError`) and says itself what became of it. */
export const usePayLoanUntilChecked = () => usePayLoan(undefined, writePayment);
