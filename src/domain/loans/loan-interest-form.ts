import type { Category, CategoryId } from '../categories/category';
import { mainCategoryChoices } from '../categories/category-choices';
import type { CategoryKind } from '../entries/entry-facts';
import { evaluateAmountExpression, type ExpressionError } from '../money/amount-expression';
import { amountMessage } from '../money/amount-message';
import { formatAmount, type NumberMarks } from '../money/amount-text';
import type { CurrencyInfo } from '../money/currency-registry';
import type { FormattingSettings } from '../money/formatting-settings';
import { formatMoneyDisplay } from '../money/money-display';
import { isTooLarge, type TotalAmount } from '../money/total-amount';
import { err, ok, type Result } from '../result';
import type { Loan } from './loan';
import { loanCategoryKind } from './loan-actions';
import {
  CHOOSE_CATEGORY_TEXT,
  goesToLoanText,
  INTEREST_ABOVE_PAYMENT_TEXT,
  NO_CATEGORY_TEXT,
  overLeftText,
} from './loan-interest-text';
import { interestToFit } from './loan-part';

/**
 * What the interest field of a Loan payment shows.
 * Import this file by its path, not through the barrel, so it stays out of the main chunk.
 */
export interface LoanInterestInput {
  readonly loan: Pick<Loan, 'startMode' | 'direction' | 'interestCategoryId'>;
  /** The largest Loan part allowed. */
  readonly atMost: TotalAmount;
  /** Null while Amount is empty or not an amount. */
  readonly amount: number | null;
  readonly interestText: string;
  readonly chosenId: CategoryId | null;
  /** A field was left that makes the errors show. */
  readonly left: boolean;
  readonly categories: readonly Category[];
  readonly info: CurrencyInfo;
  readonly marks: NumberMarks;
  readonly settings: FormattingSettings;
}

export interface LoanInterestView {
  readonly shown: boolean;
  /** Minor Units; null for text that is no amount or below zero. */
  readonly interest: number | null;
  readonly error: string | null;
  readonly category: {
    readonly kind: CategoryKind;
    readonly value: CategoryId | null;
    readonly error: string | null;
  } | null;
  readonly question: { readonly text: string; readonly fill: string } | null;
  readonly line: string | null;
  readonly blocked: boolean;
}

const HIDDEN: LoanInterestView = {
  shown: false,
  interest: 0,
  error: null,
  category: null,
  question: null,
  line: null,
  blocked: false,
};

/** An empty field is no interest. */
function readInterest(input: LoanInterestInput): Result<number, ExpressionError> {
  const { interestText, info, marks } = input;
  if (interestText.trim() === '') return ok(0);
  const read = evaluateAmountExpression(interestText, info, marks, { allowZero: true });
  return read.ok ? ok(read.value.amount) : err(read.error);
}

/** The Category to ask for: interest on a Loan that has none yet. `missing`: none can be picked. */
function askCategory(input: LoanInterestInput, interest: number) {
  const { loan, categories, chosenId } = input;
  if (interest <= 0 || loan.interestCategoryId !== null) return { category: null, missing: false };
  const kind = loanCategoryKind(loan, 'payment');
  const offered = mainCategoryChoices(categories, kind, null);
  if (offered.length === 0) return { category: null, missing: true };
  const value = offered.some(({ id }) => id === chosenId) ? chosenId : null;
  const error = value === null ? CHOOSE_CATEGORY_TEXT : null;
  return { category: { kind, value, error }, missing: false };
}

/** The question for a Loan part above what is left, with the interest that would fit. */
function overLeft(input: LoanInterestInput, interest: number) {
  const { amount, atMost, info, marks, settings } = input;
  if (amount === null || isTooLarge(atMost) || atMost <= 0 || amount - interest <= atMost) {
    return null;
  }
  const other = interestToFit(amount, atMost);
  if (other === null) return null;
  const money = (value: number) => formatMoneyDisplay(value, info, { settings });
  return {
    text: overLeftText(money(atMost), money(other)),
    fill: formatAmount(other, info, marks),
  };
}

export function loanInterestView(input: LoanInterestInput): LoanInterestView {
  if (input.loan.startMode !== 'account') return HIDDEN;
  const { amount, left, info, marks, settings } = input;
  const read = readInterest(input);
  const interest = read.ok ? read.value : null;
  const abovePayment = interest !== null && amount !== null && interest > amount;
  const { category, missing } = askCategory(input, interest ?? 0);
  const question = interest === null ? null : overLeft(input, interest);

  let error: string | null = null;
  if (!read.ok && left) error = amountMessage(read.error, info, marks);
  else if (abovePayment && left) error = INTEREST_ABOVE_PAYMENT_TEXT;
  else if (missing) error = NO_CATEGORY_TEXT;

  const refused = interest === null || abovePayment || missing;
  const line =
    refused || interest === 0 || amount === null || question !== null
      ? null
      : goesToLoanText(formatMoneyDisplay(amount - interest, info, { settings }));
  const unchosen = category?.value === null;
  const blocked = refused || unchosen || question !== null;
  return { shown: true, interest, error, category, question, line, blocked };
}
