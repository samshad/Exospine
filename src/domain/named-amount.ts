import { AMOUNT_NOT_POSITIVE_TEXT } from './money/amount-message';
import { parseCurrencyCode } from './money/currency-code';

/** The problems of a named money target that Budgets and Goals share. */
export type NamedAmountProblem = 'name-required' | 'amount-not-positive' | 'currency-invalid';

/**
 * The name is not blank, the amount is a whole number of minor units above zero (the editors'
 * rule), and the currency is a valid code as written. In that fixed order, each at most once.
 */
export function namedAmountProblems(item: {
  readonly name: string;
  readonly amount: number;
  readonly currency: string;
}): NamedAmountProblem[] {
  const problems: NamedAmountProblem[] = [];
  if (item.name.trim() === '') problems.push('name-required');
  if (!Number.isSafeInteger(item.amount) || item.amount <= 0) problems.push('amount-not-positive');
  const code = parseCurrencyCode(item.currency);
  if (!code.ok || code.value !== item.currency) problems.push('currency-invalid');
  return problems;
}

/** Fields whose error waits until the person has been in them and left. */
export type TouchedField = 'name' | 'amount';

/** The name and amount errors to show: each waits for its field to be touched. */
export function namedAmountErrors(
  problems: readonly string[],
  touched: ReadonlySet<TouchedField>,
  nameError: string,
): { name?: string; amount?: string } {
  const errors: { name?: string; amount?: string } = {};
  if (touched.has('name') && problems.includes('name-required')) errors.name = nameError;
  if (touched.has('amount') && problems.includes('amount-not-positive')) {
    errors.amount = AMOUNT_NOT_POSITIVE_TEXT;
  }
  return errors;
}
