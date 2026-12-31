import type { CivilDate } from '../dates/civil-date';
import { letterSymbols, plain, withoutDot } from '../money/amount-field-text';
import type { NumberMarks } from '../money/amount-text';
import { parseCurrencyCode, type CurrencyCode } from '../money/currency-code';
import { ISO_REGISTRY, type CurrencyInfo } from '../money/currency-registry';
import { resolveCurrencySymbol } from '../money/money-symbol';

export type SearchTerm =
  | { readonly kind: 'text'; readonly text: string }
  | {
      readonly kind: 'amount';
      readonly whole: string;
      readonly fraction: string;
      /** Set when a currency code followed the amount; only that currency matches then. */
      readonly currency?: CurrencyCode;
    }
  | { readonly kind: 'date'; readonly date: CivilDate }
  | { readonly kind: 'year'; readonly year: number };

/** Any term in the clause may match; every clause must match. */
export type SearchClause = readonly SearchTerm[];

type AmountTerm = Extract<SearchTerm, { kind: 'amount' }>;

/** One word or one date phrase of the search text, and how it follows the one before. */
export interface SearchUnit {
  readonly link: 'space' | 'and' | 'or';
  /** Null for a date phrase. */
  readonly word: string | null;
  readonly terms: readonly SearchTerm[];
}

export interface AmountReading {
  readonly marks: NumberMarks;
  readonly info: (code: CurrencyCode) => CurrencyInfo;
}

/** Units `start` to before `end` that read as one amount: number, maybe symbol, maybe code. */
export interface AmountPhrase {
  readonly start: number;
  readonly end: number;
  readonly amount: AmountTerm;
  /** From the code, which is then the last unit. */
  readonly currency?: CurrencyCode;
  /** The number is readable only with the code's own symbol ("kr25.00 SEK"). */
  readonly ownOnly: boolean;
}

interface NumberRead {
  readonly amount: AmountTerm;
  readonly joinedSymbol: boolean;
  readonly ownOnly: boolean;
}

/** A leading sign or currency symbol, in either order: "-12", "$12.50", "-$12", "$-12". */
const AMOUNT_PREFIX = /^(?:[-+\u2212]\p{Sc}?|\p{Sc}[-+\u2212]?)/u;

function stripGroupedThousands(rawWhole: string, thousands: string): string | null {
  if (thousands === '' || !rawWhole.includes(thousands)) return rawWhole;
  const groups = rawWhole.split(thousands);
  const [first, ...rest] = groups;
  if (first === undefined || !/^\d{1,3}$/.test(first)) return null;
  if (rest.length === 0 || rest.some((g) => !/^\d{3}$/.test(g))) return null;
  return groups.join('');
}

export function numberTerm(word: string, marks: NumberMarks): AmountTerm | null {
  const bare = word.replace(AMOUNT_PREFIX, '');
  const parts = bare.split(marks.decimal);
  if (parts.length > 2) return null;
  const whole = stripGroupedThousands(parts[0] ?? '', marks.thousands);
  const fraction = parts[1] ?? '';
  if (whole === null || !/^\d+$/.test(whole) || !/^\d*$/.test(fraction)) return null;
  return { kind: 'amount', whole, fraction };
}

/** One money sign, or a known symbol with letters of two characters or more. */
function isSymbol(word: string): boolean {
  if (/^\p{Sc}$/u.test(word)) return true;
  const name = withoutDot(word);
  return Array.from(name).length >= 2 && letterSymbols().has(name);
}

function currencyCodeOf(word: string, { info }: AmountReading): CurrencyCode | null {
  const code = parseCurrencyCode(word);
  if (!code.ok) return null;
  return ISO_REGISTRY.find(code.value).ok || info(code.value).isCustom ? code.value : null;
}

/** The currency's own symbol, with and without its last dot; one letter counts here. */
function ownSymbols(code: CurrencyCode, { info }: AmountReading): readonly string[] {
  const own = plain(resolveCurrencySymbol(info(code)));
  return [own, withoutDot(own)].filter((symbol) => symbol !== '');
}

/** A number, or a number with a symbol joined after it ("12,50€"). */
function withSuffix(
  text: string,
  isSuffix: (word: string) => boolean,
  marks: NumberMarks,
): Omit<NumberRead, 'ownOnly'> | null {
  const bare = numberTerm(text, marks);
  if (bare !== null) return { amount: bare, joinedSymbol: false };
  for (let i = 1; i < text.length; i++) {
    if (!isSuffix(text.slice(i))) continue;
    const amount = numberTerm(text.slice(0, i), marks);
    if (amount !== null) return { amount, joinedSymbol: true };
  }
  return null;
}

/** The text without `symbol` before its digits, a sign before the symbol kept. */
function withoutPrefix(text: string, symbol: string): string[] {
  const sign = /^[-+\u2212]?/.exec(text)?.[0] ?? '';
  const rest = text.slice(sign.length);
  return rest.startsWith(symbol) ? [`${sign}${rest.slice(symbol.length)}`] : [];
}

/** Reads a number word, trying the `own` symbols of a code only when nothing else reads it. */
function readNumber(text: string, own: readonly string[], marks: NumberMarks): NumberRead | null {
  const read = withSuffix(text, isSymbol, marks);
  if (read !== null) return { ...read, ownOnly: false };
  if (own.length === 0) return null;
  const isAnySymbol = (word: string) => isSymbol(word) || own.includes(word);
  for (const candidate of [text, ...own.flatMap((symbol) => withoutPrefix(text, symbol))]) {
    const found = withSuffix(candidate, isAnySymbol, marks);
    if (found !== null) return { ...found, ownOnly: true };
  }
  return null;
}

/** The word of a unit that may go on a phrase: a word after a plain space. */
function nextWord(units: readonly SearchUnit[], at: number): string | null {
  const unit = units[at];
  return unit?.link === 'space' ? unit.word : null;
}

function phrase(
  start: number,
  end: number,
  { amount, ownOnly }: NumberRead,
  currency?: CurrencyCode,
): AmountPhrase {
  return { start, end, amount, ownOnly, ...(currency === undefined ? {} : { currency }) };
}

/** The phrase whose number is `text`, units `start` to `last`, with the symbol and code after it. */
function phraseOf(
  units: readonly SearchUnit[],
  start: number,
  last: number,
  text: string,
  reading: AmountReading,
): AmountPhrase | null {
  const next = nextWord(units, last + 1);
  const after = next === null ? null : nextWord(units, last + 2);
  const afterCode = after === null ? null : currencyCodeOf(after, reading);
  if (next !== null && afterCode !== null) {
    const own = ownSymbols(afterCode, reading);
    const read = readNumber(text, own, reading.marks);
    if (read !== null && !read.joinedSymbol && (isSymbol(next) || own.includes(next))) {
      return phrase(start, last + 3, read, afterCode);
    }
  }
  const code = next === null ? null : currencyCodeOf(next, reading);
  if (code !== null) {
    const read = readNumber(text, ownSymbols(code, reading), reading.marks);
    if (read !== null) return phrase(start, last + 2, read, code);
  }
  const read = readNumber(text, [], reading.marks);
  if (read === null) return null;
  const hasSymbol = !read.joinedSymbol && next !== null && isSymbol(next);
  return phrase(start, hasSymbol ? last + 2 : last + 1, read);
}

/** The longest amount that starts at `start`; a space parts its thousands only as their mark. */
function phraseAt(
  units: readonly SearchUnit[],
  start: number,
  reading: AmountReading,
): AmountPhrase | null {
  const first = units[start]?.word ?? null;
  if (first === null) return null;
  const words = [first];
  if (/\s/.test(reading.marks.thousands)) {
    let word = nextWord(units, start + 1);
    while (word !== null && /^\d{3}/.test(word)) {
      words.push(word);
      word = nextWord(units, start + words.length);
    }
  }
  for (let count = words.length; count > 0; count--) {
    const text = words.slice(0, count).join(reading.marks.thousands);
    const found = phraseOf(units, start, start + count - 1, text, reading);
    if (found !== null) return found;
  }
  return null;
}

/** Amount phrases from left to right, without overlap, that start before unit `limit`. */
export function findAmountPhrases(
  units: readonly SearchUnit[],
  limit: number,
  reading: AmountReading,
): AmountPhrase[] {
  const phrases: AmountPhrase[] = [];
  let at = 0;
  while (at < Math.min(units.length, limit)) {
    const found = phraseAt(units, at, reading);
    if (found !== null) phrases.push(found);
    at = found?.end ?? at + 1;
  }
  return phrases;
}
