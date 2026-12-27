import type { EntrySort } from '@/domain';

import type { SqlValue } from '../client/db-client';
import type { FilterSqlContext } from './entry-filter-sql';
import { joinFragments, type SqlFragment } from './sql-fragment';

interface SortKey {
  readonly expr: SqlFragment;
  readonly descending: boolean;
}

/** One value per sort key, read from the last row of a page. */
export type SortCursor = readonly SqlValue[];

const plain = (sql: string, descending: boolean): SortKey => ({
  expr: { sql, params: [] },
  descending,
});

/** Newest first as the list has always been ordered (02 §4.4.14). */
function listKeys(descending: boolean): SortKey[] {
  return [
    plain('e.occurred_on', descending),
    plain('COALESCE(e.time_of_day, -1)', descending),
    plain('e.created_at', descending),
    plain('e.id', descending),
  ];
}

/** `amount / 10^exponent` in the row's own currency, so ¥5,000 outranks $50.00 (D10). */
function realValue(ctx: FilterSqlContext): SqlFragment {
  const params: SqlValue[] = [];
  const cases = ctx.currencies.map((code) => {
    params.push(code, 10 ** ctx.info(code).exponent);
    return 'WHEN ? THEN e.amount * 1.0 / ?';
  });
  return { sql: `CASE e.currency ${cases.join(' ')} ELSE e.amount / 100.0 END`, params };
}

function keysFor(sort: EntrySort, ctx: FilterSqlContext): SortKey[] {
  switch (sort) {
    case 'newest':
      return listKeys(true);
    case 'oldest':
      return listKeys(false);
    case 'largest':
      return [{ expr: realValue(ctx), descending: true }, ...listKeys(true)];
    case 'smallest':
      return [{ expr: realValue(ctx), descending: false }, ...listKeys(true)];
    case 'title':
      return [
        plain("CASE WHEN e.title = '' THEN 1 ELSE 0 END", false),
        plain('fold(e.title)', false),
        ...listKeys(true),
      ];
  }
}

export interface SortSql {
  /** `, <key> AS k0, <key> AS k1 …` to append to the SELECT list. */
  readonly select: SqlFragment;
  /** The `k0 … kN` column names, in key order. */
  readonly columns: readonly string[];
  /** After `ORDER BY`. */
  readonly orderBy: SqlFragment;
  /** A condition for rows after `cursor`; null for the first page. */
  readonly after: (cursor: SortCursor | null) => SqlFragment | null;
}

/** The order of one sort, how to read its key values, and the keyset condition after them. */
export function sortSql(sort: EntrySort, ctx: FilterSqlContext): SortSql {
  const keys = keysFor(sort, ctx);
  const columns = keys.map((_, i) => `k${String(i)}`);
  const select = joinFragments(
    keys.map((k, i) => ({ sql: `${k.expr.sql} AS k${String(i)}`, params: k.expr.params })),
    ', ',
  );
  const orderBy = joinFragments(
    keys.map((k) => ({
      sql: `${k.expr.sql} ${k.descending ? 'DESC' : 'ASC'}`,
      params: k.expr.params,
    })),
    ', ',
  );
  const after = (cursor: SortCursor | null): SqlFragment | null => {
    if (cursor === null) return null;
    const branches: SqlFragment[] = keys.map((key, i) => {
      const equal = keys.slice(0, i).map((k, j) => ({
        sql: `${k.expr.sql} = ?`,
        params: [...k.expr.params, cursor[j] ?? null],
      }));
      const beyond: SqlFragment = {
        sql: `${key.expr.sql} ${key.descending ? '<' : '>'} ?`,
        params: [...key.expr.params, cursor[i] ?? null],
      };
      const all = joinFragments([...equal, beyond], ' AND ');
      return { sql: `(${all.sql})`, params: all.params };
    });
    const either = joinFragments(branches, ' OR ');
    return { sql: `(${either.sql})`, params: either.params };
  };
  return { select, columns, orderBy, after };
}
