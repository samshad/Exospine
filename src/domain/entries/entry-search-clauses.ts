import type { AmountPhrase, SearchTerm, SearchUnit } from './entry-search-amounts';

/** A phrase, or a unit that is in none. */
interface Item {
  readonly start: number;
  readonly end: number;
  readonly phrase?: AmountPhrase;
}

/** The first `limit` units as clauses: an `or` puts a unit into the clause before it. */
function clausesOf(units: readonly SearchUnit[], limit: number) {
  const clauses: SearchTerm[][] = [];
  const clauseOfUnit = units.slice(0, limit).map((unit) => {
    const last = clauses[clauses.length - 1];
    if (unit.link === 'or' && last !== undefined) {
      last.push(...unit.terms);
      return last;
    }
    const clause = [...unit.terms];
    clauses.push(clause);
    return clause;
  });
  return { clauses, clauseOfUnit };
}

function addTerm(clause: SearchTerm[] | undefined, term: SearchTerm): void {
  const key = JSON.stringify(term);
  if (clause !== undefined && !clause.some((t) => JSON.stringify(t) === key)) clause.push(term);
}

/** The amount with its currency when the phrase has one, else without. */
function fullest({ amount, currency }: AmountPhrase): SearchTerm {
  return currency === undefined ? amount : { ...amount, currency };
}

/** Adds the readings of one phrase beside what the clauses of its units hold. */
function addPhrase(found: AmountPhrase, clauseOfUnit: readonly SearchTerm[][]): void {
  const { start, end, amount, currency, ownOnly } = found;
  const codeAt = currency === undefined ? end : end - 1;
  for (let at = start; at < end; at++) {
    if (at < codeAt && !ownOnly) addTerm(clauseOfUnit[at], amount);
    if (currency !== undefined) addTerm(clauseOfUnit[at], fullest(found));
  }
}

/** The phrases and the other units before `limit`, split where no `or` links them. */
function chainsOf(
  units: readonly SearchUnit[],
  phrases: readonly AmountPhrase[],
  limit: number,
): Item[][] {
  const startingAt = new Map(phrases.map((p) => [p.start, p]));
  const chains: Item[][] = [];
  let at = 0;
  while (at < Math.min(units.length, limit)) {
    const found = startingAt.get(at);
    const item = { start: at, end: found?.end ?? at + 1, ...(found ? { phrase: found } : {}) };
    const chain = chains[chains.length - 1];
    if (units[at]?.link === 'or' && chain !== undefined) chain.push(item);
    else chains.push([item]);
    at = item.end;
  }
  return chains;
}

/** What one side of an `or` can match: a unit's terms, or a longer phrase's fullest amount. */
function wholeTerms(units: readonly SearchUnit[], { start, end, phrase }: Item): SearchTerm[] {
  const amount = phrase === undefined ? [] : [fullest(phrase)];
  return end - start > 1 ? amount : [...(units[start]?.terms ?? []), ...amount];
}

/**
 * An `or` beside an amount of several words means the whole amount: every clause of such a chain
 * also gets what each of its sides can match, so nothing is asked of both sides at once.
 */
function widenChain(
  units: readonly SearchUnit[],
  chain: readonly Item[],
  clauseOfUnit: readonly SearchTerm[][],
): void {
  if (chain.length < 2 || !chain.some(({ start, end }) => end - start > 1)) return;
  const terms = chain.flatMap((item) => wholeTerms(units, item));
  for (const { start, end } of chain) {
    for (let at = start; at < end; at++) {
      for (const term of terms) addTerm(clauseOfUnit[at], term);
    }
  }
}

/** The clauses of the first `limit` units, with the amount phrases read beside their words. */
export function searchClauses(
  units: readonly SearchUnit[],
  phrases: readonly AmountPhrase[],
  limit: number,
): SearchTerm[][] {
  const { clauses, clauseOfUnit } = clausesOf(units, limit);
  for (const found of phrases) addPhrase(found, clauseOfUnit);
  for (const chain of chainsOf(units, phrases, limit)) widenChain(units, chain, clauseOfUnit);
  return clauses;
}
