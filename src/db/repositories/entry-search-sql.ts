import {
  amountTermRange,
  type CurrencyCode,
  type CurrencyInfo,
  type SearchClause,
  type SearchTerm,
} from '@/domain';

import { joinFragments, type SqlFragment } from './sql-fragment';

/** Table aliases of one half of an Entry: the Entry, its Account, Category and Subcategory. */
export interface HalfAliases {
  readonly entry: string;
  readonly account: string;
  readonly category: string;
  readonly subcategory: string;
}

export const OWN_HALF: HalfAliases = { entry: 'e', account: 'a', category: 'c', subcategory: 's' };
export const PARTNER_HALF: HalfAliases = {
  entry: 'p',
  account: 'pa',
  category: 'pc',
  subcategory: 'ps',
};

function termFragment(
  term: SearchTerm,
  h: HalfAliases,
  currencies: readonly CurrencyCode[],
  info: (code: CurrencyCode) => CurrencyInfo,
): SqlFragment {
  switch (term.kind) {
    case 'text': {
      const fields = [
        `${h.entry}.title`,
        `${h.entry}.note`,
        `${h.account}.name`,
        `${h.category}.name`,
        `${h.subcategory}.name`,
      ];
      return {
        sql: fields.map((f) => `instr(fold(${f}), ?) > 0`).join(' OR '),
        params: fields.map(() => term.text),
      };
    }
    case 'date':
      return { sql: `${h.entry}.occurred_on = ?`, params: [term.date] };
    case 'year':
      return { sql: `substr(${h.entry}.occurred_on, 1, 4) = ?`, params: [String(term.year)] };
    case 'amount': {
      const parts: SqlFragment[] = [];
      for (const code of currencies) {
        const range = amountTermRange(term, info(code));
        if (range === null) continue;
        parts.push({
          sql: `(${h.entry}.currency = ? AND ${h.entry}.amount BETWEEN ? AND ?)`,
          params: [code, range[0], range[1]],
        });
      }
      return parts.length === 0 ? { sql: '0', params: [] } : joinFragments(parts, ' OR ');
    }
  }
}

/**
 * Every clause must match; within a clause any term may. A term may match
 * the row itself or, for a Transfer, its other half (D9).
 */
export function searchFragment(
  clauses: readonly SearchClause[],
  currencies: readonly CurrencyCode[],
  info: (code: CurrencyCode) => CurrencyInfo,
): SqlFragment | null {
  if (clauses.length === 0) return null;
  const perClause = clauses.map((clause) => {
    const terms = clause.flatMap((term) => [
      termFragment(term, OWN_HALF, currencies, info),
      termFragment(term, PARTNER_HALF, currencies, info),
    ]);
    const joined = joinFragments(
      terms.map((t) => ({ sql: `(${t.sql})`, params: t.params })),
      ' OR ',
    );
    return { sql: `(${joined.sql})`, params: joined.params };
  });
  return joinFragments(perClause, ' AND ');
}
