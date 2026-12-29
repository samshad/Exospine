import { countedLabel, type LoanDirection } from '@/domain';
import { ACCOUNT_TEXT, CURRENCY_TEXT } from '@/shared/lib/common-texts';
import { COLOUR_TEXT, SHOW_ON_OVERVIEW_TEXT } from '@/shared/lib/field-texts';

import { BORROWED_TEXT, INSTALLMENTS_TEXT, LENT_TEXT } from './loan-text';

/** The Loan editor's texts (plan §6, §10 and the accepted non-spec texts; 03 §2.5.15). */
export const DIRECTION_LABEL = 'Lent or borrowed';
export const DIRECTION_OPTIONS: readonly { value: LoanDirection; label: string }[] = [
  { value: 'lent', label: LENT_TEXT },
  { value: 'borrowed', label: BORROWED_TEXT },
];
export const LOAN_NAME_LABEL = 'Loan name';
export const LOAN_NAME_HINT = 'e.g. Loan to Sam, E-bike financing';
export const LOAN_NAME_ERROR = 'Enter a loan name';
export const LOAN_AMOUNT_LABEL = 'Loan amount';
export const AMOUNT_BELOW_SETTLED_TEXT = 'Enter at least what was already paid or forgiven';
/** The same, once more was lent or borrowed later: what the first amount must reach. */
export const amountAtLeastText = (amount: string): string => `Enter at least ${amount}`;
export const BORROW_MORE_NOTE = 'To borrow or lend more, use the loan page.';
export const AMOUNT_CLOSED_TEXT = "This account is closed, so the amount can't be changed.";
/** Under the amount and the Start date while `startRowGone` holds. */
export const START_GONE_TEXT =
  "An entry added later now comes first on this loan, so the amount and the start date can't be changed. Restore the loan's first entry from Recently Deleted. If you can't, delete the later entry and add it again on the loan page.";
export const SOURCE_LABEL = 'Source';
export const SOURCE_HINT = 'Who it came from or went to (optional)';
export const PRODUCT_LABEL = 'Product';
export const PRODUCT_HINT = 'Name this product';

/** Where the money started (Q2): the question and its two answers follow the direction. */
export const START_QUESTION: Record<
  LoanDirection,
  { label: string; account: string; none: string }
> = {
  borrowed: {
    label: 'Where did the money go?',
    account: 'Into one of my accounts',
    none: 'Straight to a purchase (e.g. store financing)',
  },
  lent: {
    label: 'Where did the money come from?',
    account: 'From one of my accounts',
    none: 'Not from my accounts (e.g. I paid their bill)',
  },
};
export const ACCOUNT_LABEL = ACCOUNT_TEXT;
export const CURRENCY_LABEL = CURRENCY_TEXT;
export const NO_ACCOUNT_NOTE = 'Add an account to put the money into one.';
export const STAYS_IN_ACCOUNT_NOTE = 'This loan has payments, so it stays in this account.';
export const LOCK_NOTE =
  'Lent or borrowed, where the money started, the account and the currency are fixed once a loan has payments.';

/** The Book picker's existing placeholder. */
export { BOOK_PLACEHOLDER } from '@/domain';

export const COUNT_UNDER_LABEL = 'Count payments under';

export const countsAsText = (direction: LoanDirection): string =>
  direction === 'lent' ? 'These payments count as Income.' : 'These payments count as Expense.';

/** In place of `LOCK_NOTE` when only the first Entry's Closed Account locks these. */
export const ROW_LOCK_NOTE =
  "This loan started in a closed account, so lent or borrowed, where the money started and the currency can't be changed.";

/** Under the interest Category, once it is cleared and a payment has interest. */
export const INTEREST_NEEDS_CATEGORY_TEXT =
  'This loan has interest or fees, so it needs a category.';

export const REPAID_LABEL = "How it's repaid";
export const PLAN_OPTIONS = [
  { value: 'flexible', label: 'Flexible' },
  { value: 'installments', label: INSTALLMENTS_TEXT },
] as const;
export const TERM_LABEL = 'Term (optional)';
export const termText = (months: number): string => `${String(months)} months`;
export const CUSTOM_TERM_TEXT = 'Custom';
export const CUSTOM_TERM_LABEL = 'Number of months';
export const TERM_ERROR = 'Enter 1 or more months';
export const COUNT_LABEL = 'Number of payments';
export const COUNT_ERROR = 'Enter the number of payments';
export const FIRST_DUE_LABEL = 'First due date';

/** The count noun of an Installment: "1 installment", "4 installments". */
export const INSTALLMENT_NOUN = { singular: 'installment', plural: 'installments' } as const;
export const FIRST_DUE_LOCKED_TEXT = 'The first due date is fixed once a loan has payments.';
export const EVERY_HINT = 'Enter how often a payment is due';
/** Under the payment field when the typed value differs from the even share (non-spec text 37). */
export const eachInstallmentHint = (amount: string): string =>
  `Each installment is ${amount}, set by the number of payments.`;
export const RECALCULATE_TEXT = 'Recalculate';
export const PAST_PAYMENTS_NOTE =
  'Past payments stay as recorded; upcoming installments will update.';

/** The payment field: monthly plans say "monthly" (Q11); a Lent plan is only expected (owner decision 5). */
export function paymentLabel(direction: LoanDirection, monthly: boolean): string {
  if (direction === 'lent')
    return monthly ? 'Expected monthly payment' : 'Expected payment each time';
  return monthly ? 'Monthly payment' : 'Payment each time';
}

export const PAY_EACH_LABEL: Record<LoanDirection, string> = {
  borrowed: 'You pay each time',
  lent: 'They pay you each time',
};
export const payBelowShareText = (amount: string): string =>
  `Each payment must be at least ${amount} to pay back the loan.`;

export const START_DATE_LABEL = 'Start date';
export const TARGET_DATE_LABEL = 'Target date';
export const TARGET_BEFORE_START_TEXT = 'The target date is before the start date';
export const FIRST_DUE_BEFORE_START_TEXT = 'The first due date is before the start date';
export const COLOUR_LABEL = COLOUR_TEXT;
export const SHOW_ON_OVERVIEW_LABEL = SHOW_ON_OVERVIEW_TEXT;

export const DISCARD_TEXT = 'You have unsaved changes in this loan.';
export const OPEN_FAILED_TEXT =
  "Couldn't read this loan's details. Close the editor and open it again.";

/**
 * The Installment preview (stories 75, 76; non-spec text 30):
 * "12 installments of $100.00 (last $100.04), Jan 12, 2027 to Dec 12, 2027". Equal shares drop the
 * "(last ...)" part; a single installment shows its one date.
 */
export function previewText(parts: {
  count: number;
  share: string;
  last: string | null;
  first: string;
  end: string;
}): string {
  const noun = countedLabel(parts.count, INSTALLMENT_NOUN);
  const last = parts.last === null ? '' : ` (last ${parts.last})`;
  const due = parts.count === 1 ? parts.first : `${parts.first} to ${parts.end}`;
  return `${noun} of ${parts.share}${last}, ${due}`;
}

/** Under the Tax part of a store-financed Loan. */
export const LOAN_TAX_HELP_TEXT = 'Tax on what you bought. It counts once, on the start date.';
