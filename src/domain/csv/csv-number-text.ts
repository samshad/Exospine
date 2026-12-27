import { typedAmountDigits } from '../money/amount-text';

const TRAILING_DASH = /[.,][-\u2212\u2013\u2014]$/;
const ZERO_ENDING = /[.,]0{0,2}$/;
const GROUPED_WHOLE = /^[1-9]\d{0,2}([.,])\d{3}(?:\1\d{3})*$/;

const SPACE_OR_APOSTROPHE = /[ ']/;
const AMOUNT_RUN = /\d[\d.,'’\s]*/;
/** One mark before exactly three digits: "1,500" may be fifteen hundred or one and a half. */
const EITHER_WAY = /^[1-9]\d{0,2}[.,]\d{3}$/;

type DecimalMark = '.' | ',';

/**
 * A number's text with its spaces and apostrophes kept, each written one way. A closing `,-` keeps
 * its mark, which shows that "1.234,-" has a decimal comma.
 */
function tidyNumberText(raw: string): string {
  const s = raw.replace(/\s+/g, ' ').replace(/’/g, "'").trim();
  return TRAILING_DASH.test(s) ? s.slice(0, -1) : s;
}

const otherMark = (mark: DecimalMark): DecimalMark => (mark === '.' ? ',' : '.');

/** The decimal mark a tidied number shows by itself; 'either' when the text leaves it open. */
function decimalMarkOf(text: string): DecimalMark | 'either' | null {
  const marks = (text.match(/[.,]/g) ?? []) as DecimalMark[];
  const last = marks.at(-1);
  if (last === undefined) return null;
  if (marks.some((mark) => mark !== last)) return last;
  if (marks.length > 1) return otherMark(last);
  return EITHER_WAY.test(text) ? 'either' : last;
}

/**
 * A mapped file's number as plain dot-decimal digits, or null when it is not a number or a
 * thousands mark does not stand between real groups of digits (02 §5.5 rule 3). The decimal comma
 * option settles only what the text leaves open. The exponent is null while the currency is unknown.
 */
export function readMappedNumber(
  raw: string,
  decimalComma: boolean,
  exponent: number | null,
): string | null {
  const s = tidyNumberText(raw);
  const shown = decimalMarkOf(s);
  let decimal: DecimalMark = shown === ',' ? ',' : '.';
  if (shown === 'either') {
    decimal = decimalComma ? ',' : '.';
    // The option makes the text's mark a thousands mark. With three decimals a wrong option
    // would store the amount a thousand times off, so it is refused.
    if (!s.includes(decimal) && exponent !== null && exponent >= 3) return null;
  }
  const thousands = SPACE_OR_APOSTROPHE.exec(s)?.[0] ?? otherMark(decimal);
  const digits = typedAmountDigits(s, { decimal, thousands });
  if (digits === null) return null;
  const whole = digits.whole || '0';
  return digits.fraction === '' ? whole : `${whole}.${digits.fraction}`;
}

/**
 * The decimal comma option a bank file starts with, from the amounts in it; the fallback when
 * none of them shows its decimal mark, or they show both.
 */
export function guessDecimalComma(values: readonly string[], fallback: boolean): boolean {
  const shown = new Set(
    values.map((value) => decimalMarkOf(tidyNumberText(AMOUNT_RUN.exec(value)?.[0] ?? ''))),
  );
  return shown.has(',') === shown.has('.') ? fallback : shown.has(',');
}

/** An Exospine file's number as plain dot-decimal digits, or null when it is not a number. */
export function normalizeNumberString(raw: string, decimalComma: boolean): string | null {
  let s = raw.replace(/[\s\u00A0\u202F']/g, '');
  if (TRAILING_DASH.test(s)) s = s.slice(0, -2);
  if (s === '') return null;

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');

  if (hasComma && hasDot) {
    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma > lastDot) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = s.split(',');
    const p0 = parts[0] ?? '';
    const p1 = parts[1] ?? '';
    if (parts.length === 2 && (decimalComma || p1.length !== 3)) {
      s = `${p0}.${p1}`;
    } else if (parts.every((p, idx) => (idx === 0 ? /^\d{1,3}$/.test(p) : /^\d{3}$/.test(p)))) {
      s = parts.join('');
    } else if (decimalComma && parts.length === 2) {
      s = `${p0}.${p1}`;
    } else {
      return null;
    }
  } else if (hasDot) {
    const parts = s.split('.');
    if (parts.length > 2) {
      if (parts.every((p, idx) => (idx === 0 ? /^\d{1,3}$/.test(p) : /^\d{3}$/.test(p)))) {
        s = parts.join('');
      } else {
        return null;
      }
    }
  }

  return /^\d+(?:\.\d+)?$/.test(s) ? s : null;
}

/**
 * A mapped file's number in a currency without decimals (02 §5.5 rule 3): a dot or comma before
 * three digits is grouping, and a zero ending is dropped. Each text is read on its own.
 */
export function normalizeWholeNumberString(raw: string): string | null {
  const s = tidyNumberText(raw);
  const ending = ZERO_ENDING.exec(s)?.[0] ?? '';
  const whole = s.slice(0, s.length - ending.length);
  if (/^\d+$/.test(whole)) return whole;
  const separator = SPACE_OR_APOSTROPHE.exec(whole)?.[0];
  if (separator !== undefined) {
    if (/[.,]/.test(whole)) return null;
    return typedAmountDigits(whole, { decimal: '.', thousands: separator })?.whole ?? null;
  }
  const mark = GROUPED_WHOLE.exec(whole)?.[1];
  if (mark === undefined || ending.startsWith(mark)) return null;
  return whole.split(mark).join('');
}
