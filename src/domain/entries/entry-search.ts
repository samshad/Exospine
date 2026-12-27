import { civilDate, parseCivilDate, type CivilDate } from '../dates/civil-date';
import { monthNumber } from '../dates/month-names';
import { foldText } from '../text/fold';
import type { NumberMarks } from '../money/amount-text';
import type { CurrencyInfo } from '../money/currency-registry';
import { MAX_MINOR_UNITS, type MinorUnits } from '../money/money';
import { withoutSignJoiner } from '../money/sign-joiner';

export type SearchTerm =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'amount'; readonly whole: string; readonly fraction: string }
  | { readonly kind: 'date'; readonly date: CivilDate }
  | { readonly kind: 'year'; readonly year: number };

/** Any term in the clause may match; every clause must match. */
export type SearchClause = readonly SearchTerm[];

export const MAX_SEARCH_TERMS = 20;

type Token = { readonly op: 'and' | 'or' } | { readonly word: string };

/** `||` and `&&` split words even without spaces; `AND` and `OR` only as whole words. */
function tokenise(text: string): Token[] {
  return text
    .split(/\s+/)
    .flatMap((w) => w.split(/(\|\||&&)/))
    .filter((w) => w !== '')
    .map((w): Token => {
      if (w === '&&' || w === 'AND') return { op: 'and' };
      if (w === '||' || w === 'OR') return { op: 'or' };
      return { word: w };
    });
}

function wordOf(token: Token | undefined): string | null {
  return token !== undefined && 'word' in token ? token.word : null;
}

/** "march 10 2026" or "mar 10, 2026": three words become one date. */
function datePhrase(tokens: Token[], at: number): CivilDate | null {
  const month = monthNumber(foldText(wordOf(tokens[at]) ?? ''));
  const day = /^(\d{1,2}),?$/.exec(wordOf(tokens[at + 1]) ?? '');
  const year = /^(\d{4})$/.exec(wordOf(tokens[at + 2]) ?? '');
  if (month === null || day === null || year === null) return null;
  const made = civilDate(Number(year[1]), month, Number(day[1]));
  return made.ok ? made.value : null;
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

function numberTerm(word: string, marks: NumberMarks): SearchTerm | null {
  const bare = word.replace(AMOUNT_PREFIX, '');
  const parts = bare.split(marks.decimal);
  if (parts.length > 2) return null;
  const whole = stripGroupedThousands(parts[0] ?? '', marks.thousands);
  const fraction = parts[1] ?? '';
  if (whole === null || !/^\d+$/.test(whole) || !/^\d*$/.test(fraction)) return null;
  return { kind: 'amount', whole, fraction };
}

function termsOfWord(word: string, marks: NumberMarks): SearchTerm[] {
  const terms: SearchTerm[] = [{ kind: 'text', text: foldText(word) }];
  const iso = parseCivilDate(word);
  if (iso.ok) return [{ kind: 'date', date: iso.value }, ...terms];
  const amount = numberTerm(word, marks);
  if (amount !== null) terms.push(amount);
  if (/^[1-9]\d{3}$/.test(word)) terms.push({ kind: 'year', year: Number(word) });
  return terms;
}

/**
 * Splits search text into AND clauses of OR terms. Words join with a space,
 * `&&` or `AND`; `||` or `OR` joins the words on each side into one clause.
 * A number is an amount term and a text term; a leading sign or currency
 * symbol is dropped from the amount term. Only the first 20 words or
 * dates count.
 */
export function parseSearch(text: string, marks: NumberMarks): SearchClause[] {
  const tokens = tokenise(withoutSignJoiner(text));
  const clauses: SearchTerm[][] = [];
  let joinNext = false;
  let used = 0;
  for (let i = 0; i < tokens.length && used < MAX_SEARCH_TERMS; i++) {
    const token = tokens[i];
    if (token === undefined) continue;
    if ('op' in token) {
      joinNext = token.op === 'or';
      continue;
    }
    const date = datePhrase(tokens, i);
    const terms: SearchTerm[] =
      date === null ? termsOfWord(token.word, marks) : [{ kind: 'date', date }];
    if (date !== null) i += 2;
    const last = clauses[clauses.length - 1];
    if (joinNext && last !== undefined) last.push(...terms);
    else clauses.push(terms);
    joinNext = false;
    used++;
  }
  return clauses
    .map((c) => c.filter((t) => t.kind !== 'text' || t.text !== ''))
    .filter((c) => c.length > 0);
}

/**
 * The Minor Units an amount term can mean in one currency: "12.5" is
 * 1250 to 1259, "12" is 1200 to 1299. Null when the term has more decimals
 * than the currency, or is too large.
 */
export function amountTermRange(
  term: Extract<SearchTerm, { kind: 'amount' }>,
  currency: CurrencyInfo,
): [MinorUnits, MinorUnits] | null {
  if (term.fraction.length > currency.exponent) return null;
  const low = BigInt(term.whole + term.fraction.padEnd(currency.exponent, '0'));
  const high = low + 10n ** BigInt(currency.exponent - term.fraction.length) - 1n;
  if (high > BigInt(MAX_MINOR_UNITS)) return null;
  return [Number(low) as MinorUnits, Number(high) as MinorUnits];
}
