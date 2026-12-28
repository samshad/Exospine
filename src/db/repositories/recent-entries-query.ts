import {
  type BookScope,
  type CivilDate,
  EMPTY_FILTER,
  type ListRow,
  pairTransferRows,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { type EntryRow, rowToEntry } from './entry-row';
import { filterWhere, scopeOnlyContext } from './entry-filter-sql';
import { ENTRY_SELECT_COLUMNS } from './filtered-entries';
import { sortSql } from './entry-sort-sql';
import { joinFragments, placeholders, POSTED, wherePart } from './sql-fragment';
import { withTransferPartners } from './transfer-partners';

type Keyed = EntryRow & Record<string, string | number | null>;

/** Newest first over the sort-key columns `k0 … kN`, as the Entries list orders. */
function newestFirst(columns: readonly string[]): (a: Keyed, b: Keyed) => number {
  return (a, b) => {
    for (const column of columns) {
      const x = a[column] ?? '';
      const y = b[column] ?? '';
      if (x !== y) return x < y ? 1 : -1;
    }
    return 0;
  };
}

/**
 * The latest `limit` Posted list items on or after `from`, newest first, with no upper date. A Transfer is
 * never split: a half whose partner is in scope and window is fetched next to it, and a partner
 * outside the scope leaves the lone half as one signed row.
 */
export async function listRecentEntries(
  client: ReadClient,
  from: CivilDate,
  scope: BookScope,
  limit: number,
): Promise<ListRow[]> {
  const ctx = scopeOnlyContext(scope);
  const filtered = filterWhere({ ...EMPTY_FILTER, from }, ctx);
  const { joins } = filtered;
  // Only Posted Entries: a waiting or skipped one never looks like money that moved (Q5).
  const where = wherePart({ sql: `e.${POSTED}`, params: [] }, filtered.where);
  const sort = sortSql('newest', ctx);
  const select = joinFragments([{ sql: ENTRY_SELECT_COLUMNS, params: [] }, sort.select], ', ');
  const read = (condition: typeof where, tail: string, extra: number[]) =>
    client.query<Keyed>(
      `SELECT ${select.sql} FROM entries e ${joins} WHERE ${condition.sql}
        ORDER BY ${sort.orderBy.sql}${tail}`,
      [...select.params, ...condition.params, ...sort.orderBy.params, ...extra],
    );
  // Every item takes at most two rows, so twice the limit always covers `limit` items.
  const top = await read(where, ' LIMIT ?', [limit * 2]);
  const found = await withTransferPartners(
    top,
    (row) => row.transfer_group,
    (groups) =>
      read(
        wherePart(where, {
          sql: `e.transfer_group IN (${placeholders(groups.length)})`,
          params: groups,
        }),
        '',
        [],
      ),
  );
  const rows = found.sort(newestFirst(sort.columns));
  const entries = rows.flatMap((row) => rowToEntry(row) ?? []);
  return pairTransferRows(entries).slice(0, limit);
}
