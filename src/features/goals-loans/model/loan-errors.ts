import {
  AMOUNT_NOT_POSITIVE_TEXT,
  type CivilDate,
  countBelowDoneText,
  formatCivilDate,
  type LoanDirection,
  type LoanProblem,
  type TouchedField,
} from '@/domain';

import { CHOOSE_CATEGORY_TEXT } from '@/domain/loans/loan-interest-text';
import { ACCOUNT_PLACEHOLDER } from '@/domain/loans/loan-pay-text';

import type { LoanForm } from './loan-form';
import {
  BOOK_PLACEHOLDER,
  COUNT_ERROR,
  EVERY_HINT,
  FIRST_DUE_BEFORE_START_TEXT,
  INTEREST_NEEDS_CATEGORY_TEXT,
  LOAN_NAME_ERROR,
  TARGET_BEFORE_START_TEXT,
  TERM_ERROR,
} from './loan-messages';

/** `LoanProblem`s plus the checks only the form can make (a bad interval or typed payment). */
export type LoanFormProblem = LoanProblem | 'every-invalid' | 'payment-invalid';

/**
 * The error slots, one under each field. `form` is for a problem no field owns. In `firstDue`,
 * `first-due-locked` has no text: its field is disabled.
 */
export type ErrorSlot =
  | 'name'
  | 'amount'
  | 'currency'
  | 'account'
  | 'category'
  | 'book'
  | 'term'
  | 'count'
  | 'firstDue'
  | 'every'
  | 'payment'
  | 'date'
  | 'start'
  | 'form';
export type LoanFormErrors = Partial<Record<ErrorSlot, string>>;

/** The text under the Start date for `start-after-more`; null without a later Principal row. */
export const startAfterText = (
  moreOn: CivilDate | null | undefined,
  direction: LoanDirection,
): string | null => {
  if (!moreOn) return null;
  const did = direction === 'lent' ? 'lent' : 'borrowed';
  return `Pick a start date on or before ${formatCivilDate(moreOn)}, when you ${did} more.`;
};

/** The slot of a problem, from its code, so a problem added to the domain lands under its field. */
export function slotOf(problem: string): ErrorSlot {
  const rules: readonly [RegExp, ErrorSlot][] = [
    [/first-due/, 'firstDue'],
    [/^start-after/, 'start'],
    [/name/, 'name'],
    [/term/, 'term'],
    [/every|interval/, 'every'],
    [/payment/, 'payment'],
    [/installment|(^|-)count(-|$)/, 'count'],
    [/target|date/, 'date'],
    [/account/, 'account'],
    [/currency/, 'currency'],
    [/categor/, 'category'],
    [/book/, 'book'],
    [/amount|principal/, 'amount'],
  ];
  return rules.find(([pattern]) => pattern.test(problem))?.[1] ?? 'form';
}

const SLOT_TEXT: Partial<Record<ErrorSlot, string>> = {
  name: LOAN_NAME_ERROR,
  amount: AMOUNT_NOT_POSITIVE_TEXT,
  term: TERM_ERROR,
  count: COUNT_ERROR,
  every: EVERY_HINT,
  payment: AMOUNT_NOT_POSITIVE_TEXT,
  date: TARGET_BEFORE_START_TEXT,
  account: ACCOUNT_PLACEHOLDER,
  category: CHOOSE_CATEGORY_TEXT,
  book: BOOK_PLACEHOLDER,
};

/** A problem's own text, where its slot's text would be wrong or there is none. */
const problemText = (problem: string, done: number): string | undefined => {
  if (problem === 'count-below-done') return countBelowDoneText(done);
  if (problem === 'interest-category-in-use') return INTEREST_NEEDS_CATEGORY_TEXT;
  return problem === 'first-due-before-start' ? FIRST_DUE_BEFORE_START_TEXT : undefined;
};

/**
 * The texts to show for `problems`, each under its field. Name and amount wait for `touched`; the
 * payment count waits until typed or Save was blocked; every other problem shows at once. `done` is
 * the payments already made, for the count that is not above them. `worded` holds the texts the
 * caller words itself, by problem. `quietPayment` holds back the payment's text while it is typed.
 */
export function loanFormErrors(
  problems: readonly string[],
  touched: ReadonlySet<TouchedField>,
  form: LoanForm,
  floorText: string | null,
  done = 0,
  worded: Readonly<Record<string, string | null>> = {},
  quietPayment = false,
): LoanFormErrors {
  const errors: LoanFormErrors = {};
  for (const problem of problems) {
    const slot = slotOf(problem);
    const text = worded[problem] ?? problemText(problem, done) ?? SLOT_TEXT[slot];
    if (text === undefined) continue;
    if (slot === 'payment' && quietPayment) continue;
    if ((slot === 'name' || slot === 'amount') && !touched.has(slot)) continue;
    if (slot === 'count' && !touched.has('amount') && form.countText.trim() === '') continue;
    errors[slot] = text;
  }
  // The amount may not go under what was paid or forgiven (03 §2.5.15, field 3): see `floorText`.
  const under = problems.includes('amount-below-settled') || errors.amount !== undefined;
  if (floorText !== null && under) errors.amount = floorText;
  return errors;
}
