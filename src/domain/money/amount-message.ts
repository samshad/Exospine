import type { ExpressionError } from './amount-expression';
import { DEFAULT_MARKS, type NumberMarks } from './amount-text';
import type { CurrencyInfo } from './currency-registry';

/** The text under an amount that is empty or not above zero (every amount field; Budget and Goal editors). */
export const AMOUNT_NOT_POSITIVE_TEXT = 'Enter an amount above zero';

/**
 * The fixed text for an amount that could not be read (M2.1); shared by every amount field. Its
 * example sum is in the person's `marks`.
 */
export function amountMessage(
  code: ExpressionError,
  currency: CurrencyInfo,
  marks: NumberMarks = DEFAULT_MARKS,
): string {
  switch (code) {
    case 'empty':
    case 'not-above-zero':
      return AMOUNT_NOT_POSITIVE_TEXT;
    case 'too-many-decimals':
      return currency.exponent === 0
        ? `${currency.code} amounts can't have decimals`
        : `${currency.code} amounts can have at most ${String(currency.exponent)} decimals`;
    case 'divide-by-zero':
      return "You can't divide by zero";
    case 'not-a-number':
      return `Enter a number, or a sum like 12${marks.decimal}50+3${marks.decimal}20`;
    case 'too-large':
      return 'This amount is too large';
  }
}
