import { civilDate, parseCivilDate, type CivilDate } from '../dates/civil-date';
import { monthNumber } from '../dates/month-names';
import type { NumberMarks } from '../money/amount-text';
import type { CurrencyCode } from '../money/currency-code';
import { currencyInfoFor, type CurrencyInfo } from '../money/currency-registry';
import { MAX_MINOR_UNITS, type MinorUnits } from '../money/money';
import { foldText, withoutInvisible } from '../text/fold';
import {
  findAmountPhrases,
  numberTerm,
  type SearchClause,
  type SearchTerm,
  type SearchUnit,
} from './entry-search-amounts';
import { searchClauses } from './entry-search-clauses';

export type { SearchClause, SearchTerm };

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

function termsOfWord(word: string, marks: NumberMarks): SearchTerm[] {
  const terms: SearchTerm[] = [{ kind: 'text', text: foldText(word) }];
  const iso = parseCivilDate(word);
  if (iso.ok) return [{ kind: 'date', date: iso.value }, ...terms];
  const amount = numberTerm(word, marks);
  if (amount !== null) terms.push(amount);
  if (/^[1-9]\d{3}$/.test(word)) terms.push({ kind: 'year', year: Number(word) });
  return terms;
}

/** Every word and date phrase of the text, in order. */
function unitsOf(text: string, marks: NumberMarks): SearchUnit[] {
  const tokens = tokenise(withoutInvisible(text));
  const units: SearchUnit[] = [];
  let link: SearchUnit['link'] = 'space';
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === undefined) continue;
    if ('op' in token) {
      link = token.op;
      continue;
    }
    const date = datePhrase(tokens, i);
    if (date === null) {
      units.push({ link, word: token.word, terms: termsOfWord(token.word, marks) });
    } else {
      units.push({ link, word: null, terms: [{ kind: 'date', date }] });
      i += 2;
    }
    link = 'space';
  }
  return units;
}

/**
 * Splits search text into AND clauses of OR terms. Words join with a space,
 * `&&` or `AND`; `||` or `OR` joins the words on each side into one clause.
 * A number is an amount term and a text term; a leading sign or currency
 * symbol is dropped from the amount term. Only the first 20 words or
 * dates count. Invisible characters are ignored.
 *
 * An amount as the app shows it, or as copied from it ("1 250,50 $ CAD",
 * "12,50€", "kr25.00 SEK"), is also read as one amount, beside its words and
 * never in place of them. With a currency code it matches that currency.
 */
export function parseSearch(
  text: string,
  marks: NumberMarks,
  info: (code: CurrencyCode) => CurrencyInfo = currencyInfoFor,
): SearchClause[] {
  const units = unitsOf(text, marks);
  const phrases = findAmountPhrases(units, MAX_SEARCH_TERMS, { marks, info });
  return searchClauses(units, phrases, MAX_SEARCH_TERMS)
    .map((c) => c.filter((t) => t.kind !== 'text' || t.text !== ''))
    .filter((c) => c.length > 0);
}

/**
 * The Minor Units an amount term can mean in one currency: "12.5" is
 * 1250 to 1259, "12" is 1200 to 1299. Null when the term has more decimals
 * than the currency, is too large, or is for another currency.
 */
export function amountTermRange(
  term: Extract<SearchTerm, { kind: 'amount' }>,
  currency: CurrencyInfo,
): [MinorUnits, MinorUnits] | null {
  if (term.currency !== undefined && term.currency !== currency.code) return null;
  if (term.fraction.length > currency.exponent) return null;
  const low = BigInt(term.whole + term.fraction.padEnd(currency.exponent, '0'));
  const high = low + 10n ** BigInt(currency.exponent - term.fraction.length) - 1n;
  if (high > BigInt(MAX_MINOR_UNITS)) return null;
  return [Number(low) as MinorUnits, Number(high) as MinorUnits];
}
