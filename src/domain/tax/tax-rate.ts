import { DEFAULT_MARKS, NOT_A_MARK, type NumberMarks } from '../money/amount-text';
import { err, ok, type Result } from '../result';

/** A tax rate in thousandths of a percent: 15% is 15_000, 14.975% is 14_975. */
export type TaxRate = number & { readonly __brand: 'TaxRate' };

export const MAX_TAX_RATE = 99_999;

export type TaxRateError = 'invalid-rate' | 'too-many-decimals' | 'out-of-range';

export function taxRateFromThousandths(n: number): Result<TaxRate, 'out-of-range'> {
  if (!Number.isInteger(n) || n < 0 || n > MAX_TAX_RATE) return err('out-of-range');
  return ok((n === 0 ? 0 : n) as TaxRate);
}

const RATE_PATTERN = /^(\d+)(?:\.(\d+))?$/;

/**
 * Reads a percentage such as "15" or "14.975" (up to 3 decimals, below 100; larger numbers are out
 * of range). `marks` is the person's decimal mark; with a mark other than "." a typed "." is refused.
 */
export function parseTaxRate(
  text: string,
  marks: NumberMarks = DEFAULT_MARKS,
): Result<TaxRate, TaxRateError> {
  const typed = text.trim();
  if (marks.decimal !== '.' && typed.includes('.')) return err('invalid-rate');
  const match = RATE_PATTERN.exec(typed.replace(marks.decimal, '.'));
  if (!match) return err('invalid-rate');
  const whole = match[1] ?? '';
  const fraction = match[2] ?? '';
  if (fraction.length > 3) return err('too-many-decimals');
  const rate = taxRateFromThousandths(Number(whole) * 1000 + Number(fraction.padEnd(3, '0')));
  return rate.ok ? rate : err('out-of-range');
}

/**
 * Typed rate text written over from the marks it was typed in into other marks. A rate keeps its
 * value: only its decimal mark changes. A text that was no rate never becomes one: the mark that
 * would make it read becomes "/". Not `amountTextInMarks`: a rate has no thousands marks.
 */
export function taxRateTextInMarks(text: string, from: NumberMarks, to: NumberMarks): string {
  if (parseTaxRate(text, from).ok) return text.replace(from.decimal, () => to.decimal);
  return parseTaxRate(text, to).ok ? text.replace(to.decimal, NOT_A_MARK) : text;
}

/**
 * A typed rate in one plain form, only to compare two texts: the same before and after
 * `taxRateTextInMarks`. An unused "7,5" and the "7/5" it may be written as are both "7/5".
 */
export function plainTaxRateText(text: string, marks: NumberMarks): string {
  if (parseTaxRate(text, marks).ok) return taxRateTextInMarks(text, marks, DEFAULT_MARKS);
  return text.replace(/^(\s*\d+)[^\d\s](\d+\s*)$/u, `$1${NOT_A_MARK}$2`);
}

/** The rate as a percentage without trailing zeros: '14.975', '15' (with the person's decimal mark). */
export function formatTaxRate(rate: TaxRate, marks: NumberMarks = DEFAULT_MARKS): string {
  const whole = Math.floor(rate / 1000);
  const fraction = String(rate % 1000)
    .padStart(3, '0')
    .replace(/0+$/, '');
  return fraction === '' ? String(whole) : String(whole) + marks.decimal + fraction;
}
