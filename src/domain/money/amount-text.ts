import { err, ok, type Result } from '../result';
import type { CurrencyInfo } from './currency-registry';
import { MAX_MINOR_UNITS, type MinorUnits } from './money';

export type AmountError = 'empty' | 'not-a-number' | 'too-many-decimals' | 'negative' | 'too-large';

export interface NumberMarks {
  readonly decimal: string;
  readonly thousands: string;
}

export const DEFAULT_MARKS: NumberMarks = { decimal: '.', thousands: ',' };
const DIGITS = /^[0-9]*$/;

interface AmountDigits {
  readonly whole: string;
  readonly fraction: string;
}

/**
 * Splits plain amount text ("1,200.50") into its digits, wherever its thousands marks stand;
 * null when it is not a plain amount.
 */
function amountDigits(text: string, marks: NumberMarks): AmountDigits | null {
  const plain = marks.thousands === '' ? text : text.split(marks.thousands).join('');
  const parts = plain.split(marks.decimal);
  if (parts.length > 2) return null;
  const whole = parts[0] ?? '';
  const fraction = parts[1] ?? '';
  if (!DIGITS.test(whole) || !DIGITS.test(fraction) || whole + fraction === '') return null;
  return { whole, fraction };
}

/** Groups of three digits, or of two and then three as in India ("12,34,567"). */
const GROUPS = /^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})$/;

/** True when every thousands mark stands before the decimal mark, between real groups of digits. */
function isGrouped(text: string, marks: NumberMarks): boolean {
  if (marks.thousands === '' || !text.includes(marks.thousands)) return true;
  const [whole = '', fraction = ''] = text.split(marks.decimal);
  return !fraction.includes(marks.thousands) && GROUPS.test(whole.split(marks.thousands).join(','));
}

/** The spaces that banks and keyboards put between groups of digits. */
const GROUP_SPACES = /[ \u00a0\u202f\u2009]/g;

/** With a space as the thousands mark, every such space is that mark. */
function withOwnSpace(text: string, { thousands }: NumberMarks): string {
  return thousands.search(GROUP_SPACES) === 0 ? text.replace(GROUP_SPACES, thousands) : text;
}

/**
 * The digits of one typed number, alone or in a sum; null when it is no plain amount or a
 * thousands mark stands in an odd place: "12,50" is more likely 12.50 than 1,250, so it is
 * refused, and so is "0,500".
 */
export function typedAmountDigits(typed: string, marks: NumberMarks): AmountDigits | null {
  const text = withOwnSpace(typed, marks);
  const digits = amountDigits(text, marks);
  if (digits === null || !isGrouped(text, marks)) return null;
  const hasMark = marks.thousands !== '' && text.includes(marks.thousands);
  return hasMark && digits.whole.startsWith('0') ? null : digits;
}

/** A sign no person can choose as a mark, so a text that holds it never reads as an amount. */
export const NOT_A_MARK = '/';

/**
 * A typed bound written over from the marks it was typed in into other marks, with the same
 * reading by `parseTolerantAmount` in every currency. Marks change sign by sign; thousands marks
 * in odd places ("50,00" that reads as 5,000) are dropped. A text that did not read never starts
 * to read: a sign that was no mark becomes "/".
 */
export function amountTextInMarks(text: string, from: NumberMarks, to: NumberMarks): string {
  const typed = text.trim();
  const dropThousands = amountDigits(typed, from) !== null && !isGrouped(typed, from);
  const thousands = dropThousands ? '' : to.thousands;
  return Array.from(typed, (sign) => {
    if (sign === from.decimal) return to.decimal;
    if (sign === from.thousands) return thousands;
    return DIGITS.test(sign) ? sign : NOT_A_MARK;
  }).join('');
}

/**
 * True when `parseTolerantAmount` can read the text in some currency: digits, one decimal mark,
 * thousands marks and surrounding spaces, and not too large even with only the decimals typed.
 * Blank text, a sign or a stray character is false.
 */
export function isAmountSyntax(text: string, marks: NumberMarks = DEFAULT_MARKS): boolean {
  const digits = amountDigits(text.trim(), marks);
  return digits !== null && BigInt(digits.whole + digits.fraction) <= BigInt(MAX_MINOR_UNITS);
}

/**
 * Turns typed text into Minor Units. Surrounding spaces are ignored; a sign, a stray
 * character, a thousands mark in an odd place ("12,50") or too many decimals is refused.
 * Nothing is ever rounded.
 */
export function parseAmount(
  text: string,
  currency: CurrencyInfo,
  marks: NumberMarks = DEFAULT_MARKS,
): Result<MinorUnits, AmountError> {
  return readAmount(text, currency, marks, typedAmountDigits);
}

/**
 * `parseAmount` for the Minimum and Maximum of filters and reports only: a thousands mark may
 * stand anywhere ("50,00" is 5,000), because saved bounds must keep their reading (ADR 0047).
 */
export function parseTolerantAmount(
  text: string,
  currency: CurrencyInfo,
  marks: NumberMarks = DEFAULT_MARKS,
): Result<MinorUnits, AmountError> {
  return readAmount(text, currency, marks, amountDigits);
}

function readAmount(
  text: string,
  currency: CurrencyInfo,
  marks: NumberMarks,
  digitsOf: (text: string, marks: NumberMarks) => AmountDigits | null,
): Result<MinorUnits, AmountError> {
  const trimmed = text.trim();
  if (trimmed === '') return err('empty');
  if (trimmed.startsWith('-') || trimmed.startsWith('\u2212')) return err('negative');

  const digits = digitsOf(trimmed, marks);
  if (digits === null) return err('not-a-number');
  if (digits.fraction.length > currency.exponent) return err('too-many-decimals');

  const units = BigInt(digits.whole + digits.fraction.padEnd(currency.exponent, '0'));
  if (units > BigInt(MAX_MINOR_UNITS)) return err('too-large');
  return ok(Number(units) as MinorUnits);
}

/** Shows an amount with exactly the currency's decimals and no symbol. */
export function formatAmount(
  amount: number,
  currency: CurrencyInfo,
  marks: NumberMarks = DEFAULT_MARKS,
): string {
  const negative = amount < 0;
  const digits = BigInt(Math.abs(amount))
    .toString()
    .padStart(currency.exponent + 1, '0');
  const split = digits.length - currency.exponent;
  const whole = digits.slice(0, split);
  const body = currency.exponent === 0 ? whole : `${whole}${marks.decimal}${digits.slice(split)}`;
  return negative ? `-${body}` : body;
}
