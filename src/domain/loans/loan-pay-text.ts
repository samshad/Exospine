import { ACCOUNT_PLACEHOLDER } from '../accounts/account-texts';
import type { CurrencyInfo } from '../money/currency-registry';
import type { FormattingSettings } from '../money/formatting-settings';
import { formatMoneyDisplay } from '../money/money-display';
import { isTooLarge, type TotalAmount } from '../money/total-amount';
import type { LoanDirection } from './loan';
import { BEFORE_LOAN_START_TEXT } from './loan-edit-rules';
import type { LoanActionRefusal } from './loan-actions';
import { CHOOSE_CATEGORY_TEXT } from './loan-interest-text';
import { LOAN_SETTLED_TEXT, type LoanWriteRefusal } from './pay-plan';

/**
 * What a Loan payment says, for the Loan page, the Scheduled page and the Entry editor.
 * Import this file by its path, not through the barrel, so it stays out of the main chunk.
 */
export const PAYMENT_RECORDED_TEXT = 'Payment recorded';
export const PAYMENT_FAILED_TEXT = "Couldn't record the payment. Nothing was changed.";
/** An Installment paid meanwhile (another tab, a kept save, Auto-pay): nothing was written. */
export const PAYMENT_ALREADY_PAID_TEXT = 'Already paid. This payment was not recorded.';
const LOOK_FIRST_TEXT = 'Look at your payments before you record it again.';
/** The payment was sent, but reading back whether it was saved kept failing. */
export const PAYMENT_UNCHECKED_TEXT = `Couldn't check if this payment was saved. ${LOOK_FIRST_TEXT}`;
/** Non-spec text 34: a loan Undo write failed (not kept for retry); nothing changed. */
export const LOAN_UNDO_FAILED_TEXT = "Couldn't undo. Nothing was changed.";
/** A Loan action or its Undo was sent, but reading back whether it was saved kept failing. */
export const LOAN_UNCHECKED_TEXT =
  "Couldn't check if this was saved. Look at this loan before you do it again.";
export const LOAN_LOAD_FAILED_TEXT = 'Could not load this loan.';
/** The Entry editor's text, reused for a Loan that needs an account. */
export { ACCOUNT_PLACEHOLDER };
/** A Loan payment dated after today (02 §4.8.7, non-spec text 18): Entry editor and Loan page dialogs. */
export const FUTURE_PAID_DATE_TEXT = "The paid date can't be in the future.";

/** "Only $50.00 left": the amount is already formatted. */
export const onlyLeftText = (amount: string): string => `Only ${amount} left`;

/** What is left, formatted for "Only <amount> left"; null when it is too large to count. */
export const leftText = (
  remaining: TotalAmount,
  info: CurrencyInfo,
  settings: FormattingSettings,
) => (isTooLarge(remaining) ? null : formatMoneyDisplay(remaining, info, { settings }));

/**
 * What a refused action says. An Account that cannot be used, or interest with no Category, asks
 * for a choice; a reason with no text of its own (an archived Loan, a wrong interest) shares the
 * failed-save text.
 */
export function refusalText(
  words: { readonly failed: string; readonly notRecorded?: string },
  reason: LoanActionRefusal | 'not-recorded',
  left: string | null,
): string {
  switch (reason) {
    case 'not-recorded':
      return words.notRecorded ?? PAYMENT_NOT_RECORDED_TEXT;
    case 'settled':
      return LOAN_SETTLED_TEXT;
    case 'already-respread':
      return 'The installments are already spread evenly. Nothing was changed.';
    case 'above-remaining':
      return left === null ? words.failed : onlyLeftText(left);
    case 'future-date':
      return FUTURE_PAID_DATE_TEXT;
    case 'before-start':
      return BEFORE_LOAN_START_TEXT;
    case 'account':
      return ACCOUNT_PLACEHOLDER;
    case 'interest-category-required':
      return CHOOSE_CATEGORY_TEXT;
    case 'gone':
      return LOAN_LOAD_FAILED_TEXT;
    default:
      return words.failed;
  }
}

const NOT_RECORDED_TEXT = 'This payment was not recorded.';
/** Said after `PAYMENT_UNCHECKED_TEXT`: the person may have recorded it again already. */
export const PAYMENT_NOT_RECORDED_TEXT = `${NOT_RECORDED_TEXT} ${LOOK_FIRST_TEXT}`;

/** Lend more or Borrow more that was not written, for whatever reason, and never will be. */
export const moreNotRecordedText = (direction: LoanDirection): string =>
  `The money you ${direction} was not recorded. Look at this loan before you record it again.`;

/** The reasons that say, on their own, why a payment tried again later was not recorded. */
const LATE_REASONS: Partial<Record<LoanActionRefusal | LoanWriteRefusal, string>> = {
  settled: LOAN_SETTLED_TEXT,
  'above-remaining': 'It is more than what is left on this loan.',
  'future-date': FUTURE_PAID_DATE_TEXT,
  // Closed, deleted or in another currency: one reason stands for all three.
  account: "Its account can't be used.",
};

/**
 * A kept payment that was refused when it was tried again, with no dialog open: first that it was
 * not recorded, then the reason. One that only asks for another choice, or has no text, is left out.
 */
export function lateRefusalText(reason: LoanActionRefusal): string {
  const why = LATE_REASONS[reason];
  return why === undefined ? NOT_RECORDED_TEXT : `${NOT_RECORDED_TEXT} ${why}`;
}

/** The same for a stored payment that was changed, or a stored Entry that got a link, also at the press, where the form is open: so a date to change is named too. */
export function lateChangeRefusalText(reason: LoanActionRefusal | LoanWriteRefusal): string {
  const why = reason === 'before-start' ? BEFORE_LOAN_START_TEXT : LATE_REASONS[reason];
  const notSaved = 'Your change to this payment was not saved.';
  return why === undefined ? notSaved : `${notSaved} ${why}`;
}
