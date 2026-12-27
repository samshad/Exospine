import type { LoanDirection } from '@/domain';
import {
  LOAN_UNCHECKED_TEXT,
  moreNotRecordedText,
  PAYMENT_FAILED_TEXT,
  PAYMENT_NOT_RECORDED_TEXT,
  PAYMENT_RECORDED_TEXT,
  PAYMENT_UNCHECKED_TEXT,
} from '@/domain/loans/loan-pay-text';

/** `pay`: Collect payment or Pay loan. `more`: Lend more or Borrow more (Flexible Loans only). */
export type LoanActionMode = 'pay' | 'more';

/** What a Loan amount dialog says in one mode and direction (plan §6; 03 §2.5.9). */
export interface LoanActionWords {
  readonly title: string;
  readonly submit: string;
  readonly accountLabel: string;
  readonly emptyAmount: string;
  readonly saved: string;
  readonly failed: string;
  /** Known not to be written, after the Loan changed under it. */
  readonly notRecorded: string;
  /** Sent, but the check whether it was written kept failing. */
  readonly unchecked: string;
}

/** Non-spec text 16, second form: a Loan action (more, forgive, respread, undo) was not kept. */
export const LOAN_ACTION_FAILED_TEXT = "Couldn't record it. Nothing was changed.";
/** Non-spec text 15: the toast after Respread (Undo offered). */
export const RESPREAD_DONE_TEXT = 'Installments respread';
export { NO_ACCOUNT_TEXT } from '@/domain';

const PAY: Readonly<Record<LoanDirection, string>> = { lent: 'Collect', borrowed: 'Pay' };
const MORE: Readonly<Record<LoanDirection, string>> = {
  lent: 'Lend more',
  borrowed: 'Borrow more',
};

/** The words of a dialog; a payment says "Collect" or "Pay", more says "Lend more" or "Borrow more". */
export function loanActionWords(mode: LoanActionMode, direction: LoanDirection): LoanActionWords {
  const lent = direction === 'lent';
  if (mode === 'pay') {
    return {
      title: lent ? 'Collect payment' : 'Pay loan',
      submit: PAY[direction],
      accountLabel: lent ? 'Deposit to' : 'Pay from',
      emptyAmount: 'Enter a payment amount.',
      saved: PAYMENT_RECORDED_TEXT,
      failed: PAYMENT_FAILED_TEXT,
      notRecorded: PAYMENT_NOT_RECORDED_TEXT,
      unchecked: PAYMENT_UNCHECKED_TEXT,
    };
  }
  return {
    title: MORE[direction],
    submit: MORE[direction],
    accountLabel: lent ? 'Lend from' : 'Put into',
    emptyAmount: 'Enter an amount.',
    saved: lent ? 'Lent more recorded' : 'Borrowed more recorded',
    failed: LOAN_ACTION_FAILED_TEXT,
    notRecorded: moreNotRecordedText(direction),
    unchecked: LOAN_UNCHECKED_TEXT,
  };
}
