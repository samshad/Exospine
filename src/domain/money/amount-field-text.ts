import { CURRENCY_SYMBOLS } from '../csv/csv-currency-symbols';
import { isBracketedNegative } from './amount-expression';
import type { NumberMarks } from './amount-text';
import type { CurrencyInfo } from './currency-registry';
import { ISO_CURRENCIES } from './iso-currencies';
import { currencySymbol, resolveCurrencySymbol } from './money-symbol';
import { SIGN_JOINER } from './sign-joiner';

/** The calculator signs the amount field takes (03 Entry editor); the hyphen first, for patterns. */
const CALCULATOR_SIGNS = '-+\u2212*xX\u00d7/\u00f7()';
/** Stands where a currency code or symbol was, until the numbers beside it are checked. */
const GAP = '\uE000';

const LETTER = /\p{L}/u;
/** Characters a sum or a number can hold: a name made of them alone (but "XX") can be misread. */
const SUM_TEXT = /^(?!xx+$)[\d\s.,+\-\u2212*x\u00d7/\u00f7()]+$/i;
/** Money signs such as "$" and "€"; a cent sign is a hundredth, so it is not one of them. */
const MONEY_SIGN = /(?![¢\uffe0])\p{Sc}/gu;
/** Short numbers: "1.5K" is not 1.5. */
const SHORT_NUMBER = /^[kmbt]$/i;
/** Dates and phone numbers: "2026-12-24", "555-123-4567", "416 555-1234". "20-5" is a sum. */
const DATE_OR_PHONE =
  /\d([-/\u2212])\d+\1\d|\b(?:19|20)\d\d\s*([-/\u2212])\s*\d\d?\s*\2\s*\d\d?\b|\d{3} \d{3}-\d{4}\b/;
/** Banks write a negative amount in brackets, "($12.50)"; "--" is a long dash. Without spaces. */
const NEGATIVE = new RegExp(`^\\+?\\(+[^${CALCULATOR_SIGNS}]*\\)+$|[-\u2212]{2}`);
/** No longer text is an amount for `evaluateAmountExpression`. */
const MAX_LENGTH = 100;

const escaped = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
const withoutDot = (name: string): string => name.replace(/\.$/, '');
/** Without invisible marks and outer spaces, and with every space a normal one. */
const plain = (text: string): string =>
  text
    .replace(/\p{Cf}/gu, '')
    .replace(/\p{Zs}/gu, ' ')
    .trim();

const isoCodes: ReadonlySet<string> = new Set(ISO_CURRENCIES.map((c) => c.code));
let knownSymbols: ReadonlySet<string> | undefined;

/** The built-in symbols that hold letters ("kr", "zł", "C$") and are no code, without their last dot. */
function letterSymbols(): ReadonlySet<string> {
  knownSymbols ??= new Set(
    [
      ...ISO_CURRENCIES.map((c) => currencySymbol(c.code) ?? ''),
      ...CURRENCY_SYMBOLS.map(([symbol]) => symbol),
    ]
      .filter((symbol) => LETTER.test(symbol) && !isoCodes.has(symbol))
      .map((symbol) => withoutDot(plain(symbol))),
  );
  return knownSymbols;
}

/** Whether the field's own code or symbol, such as "X2" or "5", may be read as part of a sum. */
function mayBeSum(text: string, currency: CurrencyInfo, marks: NumberMarks): boolean {
  const { code } = currency;
  const symbol = plain(currency.symbol ?? '');
  const between = `[\\s.,${escaped(marks.decimal + marks.thousands)}]*`;
  return [code, symbol].some((name) => {
    const own = escaped(name);
    if (!SUM_TEXT.test(name)) {
      // "R2 500" is 500 of the code R2, or 2,500 with the symbol R, unless the code ends the text.
      const isFirst = new RegExp(`(?<![\\p{L}\\d.,])${own}${between}\\d`, 'iu').test(text);
      return name === code && /\d$/.test(name) && isFirst && !text.toUpperCase().endsWith(name);
    }
    if (/^x$/i.test(name)) return false;
    const places =
      name.length > 1 && Array.from(CALCULATOR_SIGNS).some((sign) => name.includes(sign))
        ? [`${own}(?![\\d.,])`, `(?<![\\d.,])${own}`]
        : [
            `(?:^|\\s)${own}(?:[\\s${CALCULATOR_SIGNS}]|$)`,
            ...(name === symbol ? [`^[+\\-\u2212]?\\s*${own}`] : []),
          ];
    return new RegExp(places.join('|'), 'i').test(text);
  });
}

/** A name that starts with a letter starts a word; a lone x before it is "times": "2xUSD5". */
const WORD_START = '(?:(?<!\\p{L})|(?<=(?<!\\p{L})x)|(?=[^\\p{L}\\d]))';
/** A name that ends with a letter ends a word. */
const WORD_END = '(?:(?<!\\p{L})|(?![\\p{L}\\p{M}]))';

/** The own code and symbol and the shared symbols, the longest first, each as a whole word. */
function namePattern({ code, symbol = '' }: CurrencyInfo, marks: NumberMarks): RegExp {
  const numberMarks = escaped((marks.decimal + marks.thousands).trim());
  // A digit at the edge of a name must not be one of the number beside it.
  const start = (name: string) => (/^\d/.test(name) ? '(?<![\\p{L}\\d.,])' : '');
  const codeEnd = /\d$/.test(code) ? `(?![\\d.,${numberMarks}]|\\s\\d)` : '';
  const own = [
    { name: code, end: codeEnd },
    { name: withoutDot(plain(symbol)), end: '' },
  ].filter(({ name }) => name !== '' && !SUM_TEXT.test(name));
  const names = [...own, ...Array.from(letterSymbols(), (name) => ({ name, end: '' }))]
    .sort((a, b) => b.name.length - a.name.length)
    .map(({ name, end }) => `${start(name)}${escaped(name)}${end}`);
  return new RegExp(`${WORD_START}(${names.join('|')})${WORD_END}(\\.?)`, 'giu');
}

/** Whether the dot of a symbol, right before these digits, may be their decimal mark ("kr.50"). */
function isUnclearDot(after: string, currency: CurrencyInfo, marks: NumberMarks): boolean {
  if (marks.decimal !== '.' || currency.exponent === 0 || !/^\d/.test(after)) return false;
  const number = new RegExp(`^[\\d\\s${escaped(marks.thousands)}]*`, 'u').exec(after)?.[0] ?? '';
  return after.charAt(number.length) !== '.';
}

/** Puts a gap where a symbol or the own code stands. Another code stays, so it is refused. */
function withGaps(text: string, currency: CurrencyInfo, marks: NumberMarks): string {
  const ownSymbol = withoutDot(plain(resolveCurrencySymbol(currency)));
  const isOwnCode = (name: string) =>
    name.toUpperCase() === currency.code &&
    ![ownSymbol, ...letterSymbols()].some((symbol) => symbol.toUpperCase() === name.toUpperCase());
  const named = text.replace(
    namePattern(currency, marks),
    (found: string, name: string, dot: string, at: number) => {
      const before = text.slice(0, at);
      const after = text.slice(at + found.length);
      // One letter counts only as written: "5 R" is rand, "50p" is pence.
      if (name.length === 1 && name !== ownSymbol && !letterSymbols().has(name)) return found;
      // "12.50 K" is an amount only in a currency with that symbol; "12K" and "12 $K" never are.
      if (SHORT_NUMBER.test(name) && (name !== ownSymbol || /\d(?:\s*\p{Sc})?$/u.test(before))) {
        return found;
      }
      // A code has no dot of its own: the one after it belongs to the number ("USD.50").
      if (isOwnCode(name)) return `${GAP}${dot}`;
      return dot !== '' && isUnclearDot(after, currency, marks) ? found : GAP;
    },
  );
  return named.replace(MONEY_SIGN, GAP);
}

/** One pasted number with only the setting's own marks left in it; null when it is unclear. */
function pastedNumber(text: string, currency: CurrencyInfo, marks: NumberMarks): string | null {
  const decimal = escaped(marks.decimal);
  const own = /\s/.test(marks.thousands) ? ' ' : marks.thousands;
  const signs = Array.from(new Set(`.,'\u2019${own}`)).filter((sign) => sign !== marks.decimal);
  const sign = `[${signs.map(escaped).join('')}]`;
  // Groups of three, or of two and then three as in India ("12,34,567"), all with one mark.
  const grouped = `\\d{1,3}(${sign})\\d{3}(?:\\2\\d{3})*|\\d{1,2}(${sign})(?:\\d{2}\\3)+\\d{3}`;
  const match = new RegExp(`^(${grouped}|\\d*)(${decimal}\\d*)?$`, 'u').exec(text);
  if (match === null) return null;
  const [, whole = '', , , fraction = ''] = match;
  const mark = /\D/.exec(whole)?.[0];
  if (mark === undefined) {
    // "1.500" in a sum is 1,500 from a page with a decimal comma.
    const mayBeGroup = /^[1-9]\d{0,2}$/.test(whole) && fraction.length === 4;
    const isUnclear =
      (mayBeGroup && currency.exponent < 3) || (/^0\d/.test(whole) && fraction === '');
    return isUnclear ? null : text;
  }
  if (whole.startsWith('0')) return null;
  // "1,500" from a page with a decimal comma is 1.500 in a currency with three decimals.
  const mayBeDecimal =
    mark !== own && '.,'.includes(mark) && fraction === '' && currency.exponent > 2;
  if (mayBeDecimal && whole.split(mark).length === 2) return null;
  return `${whole.replaceAll(mark, mark === own ? marks.thousands : '')}${fraction}`;
}

/** The amount or sum in a pasted text, or null when any part of it is unknown or unclear. */
function pastedAmount(raw: string, currency: CurrencyInfo, marks: NumberMarks): string | null {
  // An invisible mark between digits parts two numbers, and a soft hyphen may be a minus.
  if (/\d\p{Cf}+\d|\u00ad/u.test(raw) || raw.length > MAX_LENGTH) return null;
  const text = plain(raw);
  if (mayBeSum(text, currency, marks)) return null;
  const gapped = withGaps(text, currency, marks);
  if (
    DATE_OR_PHONE.test(gapped) ||
    NEGATIVE.test(gapped.replace(new RegExp(`[\\s${GAP}]`, 'g'), ''))
  )
    return null;
  const edges = new RegExp(`^[\\s${GAP}]+|[\\s${GAP}]+$`, 'gu');
  const pieces = gapped.split(new RegExp(`(\\s*[${escaped(CALCULATOR_SIGNS)}]\\s*)`, 'u'));
  // Every second piece is a calculator sign; the others are numbers, or empty beside a bracket.
  const read = pieces.map((piece, i) =>
    i % 2 === 1 ? piece : pastedNumber(piece.replace(edges, ''), currency, marks),
  );
  return read.includes(null) ? null : read.join('');
}

/** Whether the change is at most one key: one character put in, taken out or replaced. */
function isOneKey(rawText: string, beforeText: string): boolean {
  const raw = Array.from(rawText);
  const before = Array.from(beforeText);
  let start = 0;
  while (start < before.length && raw[start] === before[start]) start++;
  let end = 0;
  const room = Math.min(raw.length, before.length) - start;
  while (end < room && raw.at(-1 - end) === before.at(-1 - end)) end++;
  return raw.length - start - end <= 1;
}

/**
 * What the amount field holds after a change; whether that is an amount stays
 * `evaluateAmountExpression`'s call. One key typed into an amount goes or stays by itself, an x
 * as "times". A pasted text gives the right amount or is refused: codes and symbols go, and with
 * anything unknown or unclear left ("tax", "12,50", "kr.50", a date) the whole text stays. One
 * that would still read as an amount gets an invisible mark in front, so it is refused too.
 * `before` is the text the field held, or empty for a paste.
 */
export function amountFieldText(
  raw: string,
  before: string,
  currency: CurrencyInfo,
  marks: NumberMarks,
): string {
  const kept = `${marks.decimal}${marks.thousands}${CALCULATOR_SIGNS}`;
  const isKept = (char: string) => /[0-9\s]/.test(char) || kept.includes(char);
  if (Array.from(before).every(isKept) && isOneKey(raw, before)) {
    // A no-break space reads as a normal one, or as the thousands mark when that is a space.
    const space = /\s/.test(marks.thousands) ? marks.thousands : ' ';
    return Array.from(raw.replace(/[ \u00a0\u202f]/g, space))
      .filter(isKept)
      .join('');
  }
  const amount = pastedAmount(raw, currency, marks);
  if (amount !== null) return amount;
  // A bracketed amount is refused as it stands, with the message for a negative amount.
  const needsMark = Array.from(raw).every(isKept) && !isBracketedNegative(raw, currency, marks);
  return needsMark ? `${SIGN_JOINER}${raw}` : raw;
}
