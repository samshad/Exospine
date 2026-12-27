import type {
  DeleteBundle,
  DeleteMarker,
  MarkerTable,
  RecentlyDeletedItem,
  UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { asRead } from './loan-guards';
import { guardedMarkerStatement, markerStands, rowKeySql } from './marker-statements';
import { BIN_COLUMNS, itemParams } from './recently-deleted-row';
import { removeRowsStatements } from './recently-deleted-statements';
import { placeholders, type SqlFragment, wherePart } from './sql-fragment';

/** `statement` run only while `guard` holds; every statement given here ends in a WHERE clause. */
export function gated(statement: Statement, guard: SqlFragment): Statement {
  return {
    sql: `${statement.sql} AND (${guard.sql})`,
    params: [...(statement.params ?? []), ...guard.params],
  };
}

/** The latest stamp of the removed rows, read in SQL: `MAX(now, updated_at + 1)` over all of them. */
export function rowsStampSql(markers: readonly DeleteMarker[], now: UtcMillis): SqlFragment {
  const byTable = new Map<MarkerTable, string[]>();
  for (const marker of markers) {
    byTable.set(marker.tableName, [...(byTable.get(marker.tableName) ?? []), marker.rowId]);
  }
  const parts = [...byTable].map(([table, ids]) => ({
    sql: `COALESCE((SELECT MAX(updated_at) + 1 FROM ${table} WHERE ${rowKeySql(table)} IN (${placeholders(ids.length)})), 0)`,
    params: ids,
  }));
  return {
    sql: `MAX(?, ${parts.map((part) => part.sql).join(', ')})`,
    params: [now, ...parts.flatMap((part) => part.params)],
  };
}

/**
 * The bin item written only while `guard` holds, its deleted, created and updated stamps read in
 * SQL from `stamp` (see {@link rowsStampSql}), so it is never older than its markers.
 */
export function stampedBinStatement(
  item: RecentlyDeletedItem,
  stamp: SqlFragment,
  guard: SqlFragment,
): Statement {
  const fixed = BIN_COLUMNS.length - 3;
  return {
    sql: `INSERT OR REPLACE INTO recently_deleted (${BIN_COLUMNS.join(', ')})
      SELECT ${placeholders(fixed)}, ${stamp.sql}, ${stamp.sql}, ${stamp.sql}
      WHERE ${guard.sql}`,
    params: [
      ...itemParams(item).slice(0, fixed),
      ...stamp.params,
      ...stamp.params,
      ...stamp.params,
      ...guard.params,
    ],
  };
}

/** The statements of one bin item: its markers behind `first`, the rest behind `guard`. */
function itemStatements(
  item: RecentlyDeletedItem,
  markers: readonly DeleteMarker[],
  { first, guard }: { readonly first: SqlFragment; readonly guard: SqlFragment },
  now: UtcMillis,
  before: readonly Statement[] = [],
): Statement[] {
  const stamp = rowsStampSql(markers, now);
  return [
    ...markers.map((marker) =>
      guardedMarkerStatement(
        marker,
        now,
        `FROM ${marker.tableName} WHERE ${rowKeySql(marker.tableName)} = ? AND (${first.sql})`,
        [marker.rowId, ...first.params],
      ),
    ),
    stampedBinStatement(item, stamp, guard),
    ...before,
    // `removeRowsStatements` lists the item's own row first: reversed, it goes last.
    ...removeRowsStatements(item)
      .reverse()
      .map((statement) => gated(statement, guard)),
  ];
}

/**
 * One delete action of a single row (an Account, Book or Category), guarded in SQL: every
 * statement runs only while `guard` holds (the row is live and nothing uses it), so a second
 * tab, or an Entry saved after the usage read, leaves everything as it was. The markers and
 * the bin item are stamped in SQL from the live rows (`NEXT_STAMP`), so a late edit is never
 * marked with an old stamp. `before` runs ahead of the row removals and must carry `guard`
 * itself (see {@link gated}); the row is removed last, because `guard` needs it live. `later`,
 * for a `guard` that the delete's own statements would break, stands behind all but the markers;
 * `before` then carries `later`.
 */
export function guardedBundleStatements(
  bundle: DeleteBundle,
  guard: SqlFragment,
  now: UtcMillis,
  before: readonly Statement[] = [],
  later: SqlFragment = guard,
): Statement[] {
  const item = bundle.items[0];
  if (item === undefined) return [];
  return itemStatements(item, bundle.markers, { first: guard, guard: later }, now, before);
}

/** The first marker of a delete action stands: true for good once the action was written. */
export function groupBegun({ markers: [first] }: Pick<DeleteBundle, 'markers'>): SqlFragment {
  if (first === undefined) throw new Error('A delete action needs a row');
  return markerStands(first.id);
}

/**
 * One delete action of several Entries, all or nothing: the first marker is written only while
 * `guard` holds, everything else only once that marker stands. Each statement also needs its row
 * still stored with the stamp it was read with. The marker stays for good, so without the stamp
 * the batch sent again would remove rows that were restored since.
 */
export function guardedGroupStatements(
  bundle: DeleteBundle,
  guard: SqlFragment,
  now: UtcMillis,
): Statement[] {
  return bundle.items.flatMap((item, index) => {
    if (item.payload.type !== 'entry') throw new Error('A guarded group holds single Entries');
    const { entry } = item.payload;
    const row = asRead([entry]);
    const later = wherePart(groupBegun(bundle), row);
    return itemStatements(
      item,
      bundle.markers.filter((marker) => marker.rowId === entry.id),
      { first: index === 0 ? wherePart(guard, row) : later, guard: later },
      now,
    );
  });
}

/** The tables a guarded delete can target. */
type GuardedTable =
  | 'accounts'
  | 'books'
  | 'budgets'
  | 'categories'
  | 'goals'
  | 'loans'
  | 'saved_reports'
  | 'tax_filings'
  | 'tax_rates';

/**
 * After a guarded delete: true when its own bin item `itemId` is missing but the row is still
 * live, so the guard held the write back. A row that is gone was deleted (here or by another
 * tab); a present bin item means this write landed, even if another tab already undid it.
 */
export async function heldBack(
  client: ReadClient,
  table: GuardedTable,
  rowId: string,
  itemId: string,
): Promise<boolean> {
  const rows = await client.query<{ n: number }>(
    `SELECT EXISTS (SELECT 1 FROM ${table} WHERE id = ?)
      AND NOT EXISTS (SELECT 1 FROM recently_deleted WHERE id = ?) AS n`,
    [rowId, itemId],
  );
  return (rows[0]?.n ?? 0) === 1;
}

/**
 * As `heldBack`, but false too when the bin item was there and is gone again: the row was deleted
 * and put back since, and must not be deleted a second time.
 */
export async function neverDeleted(
  client: ReadClient,
  table: GuardedTable,
  rowId: string,
  itemId: string,
): Promise<boolean> {
  if (!(await heldBack(client, table, rowId, itemId))) return false;
  const rows = await client.query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM delete_markers WHERE table_name = 'recently_deleted' AND row_id = ?`,
    [itemId],
  );
  return (rows[0]?.n ?? 0) === 0;
}

/**
 * The guard "the row is live and holds what it holds now". Read it BEFORE the row: an edit saved
 * after that, a kept one too, then holds the delete back instead of being lost. The stamp does not
 * count: a kept Saved Report create stamps its row at every try and changes nothing else.
 */
export async function unchangedSinceNow(
  client: ReadClient,
  table: GuardedTable,
  id: string,
): Promise<SqlFragment> {
  const [row = {}] = await client.query<Record<string, string | number | null>>(
    `SELECT * FROM ${table} WHERE id = ?`,
    [id],
  );
  const held = Object.entries(row).filter(([column]) => column !== 'updated_at');
  return {
    sql: `EXISTS (SELECT 1 FROM ${table} WHERE id = ?${held.map(([column]) => ` AND ${column} IS ?`).join('')})`,
    params: [id, ...held.map(([, value]) => value)],
  };
}

/** True while the row is still in its table. */
export async function rowExists(
  client: ReadClient,
  table: GuardedTable,
  id: string,
): Promise<boolean> {
  const rows = await client.query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM ${table} WHERE id = ?`,
    [id],
  );
  return (rows[0]?.n ?? 0) > 0;
}
