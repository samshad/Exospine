import { deleteMarker, type MarkerTable, type UtcMillis } from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { gated } from './guarded-delete-statements';
import { guardedMarkerStatement } from './marker-statements';
import { joinFragments, NEXT_STAMP, type SqlFragment } from './sql-fragment';

/** The tables whose rows a merge removes. */
export type MergeTable = 'accounts' | 'categories';

/** Rows and stamps of a table: every write raises a stamp, so an equal state means no write. */
const stateSql = (table: MarkerTable) =>
  `(SELECT COUNT(*) || ':' || COALESCE(SUM(updated_at), 0) FROM ${table})`;

/** The guard "these tables hold what they hold now". Read it BEFORE the rows. */
export async function tablesUnchanged(
  client: ReadClient,
  tables: readonly MarkerTable[],
): Promise<SqlFragment> {
  const parts: SqlFragment[] = [];
  for (const table of tables) {
    const [row] = await client.query<{ state: string }>(`SELECT ${stateSql(table)} AS state`);
    parts.push({ sql: `${stateSql(table)} = ?`, params: [row?.state ?? ''] });
  }
  return joinFragments(parts, ' AND ');
}

/** The Delete Marker of the row a merge removes. */
const sourceMarker = (table: MergeTable, sourceId: string, now: UtcMillis) =>
  deleteMarker(`merge:${sourceId}`, { table, id: sourceId, updatedAt: now }, now);

/**
 * A merge, all or nothing. The source's Delete Marker is written first, only while `guard` holds;
 * `guard` must hold every condition that lets the source go. `statements` run only while the marker
 * this batch wrote stands next to the live source, so they must remove the source row LAST, without
 * a condition, and must not write it before. Sent a second time, the source is gone and nothing runs.
 */
export function mergeOnce(
  table: MergeTable,
  sourceId: string,
  guard: SqlFragment,
  statements: readonly Statement[],
  now: UtcMillis,
): Statement[] {
  const marker = sourceMarker(table, sourceId, now);
  // The exact stamp of this batch: the marker of an earlier merge of a restored row does not count.
  const begun: SqlFragment = {
    sql: `EXISTS (SELECT 1 FROM ${table} WHERE id = ?
      AND (SELECT deleted_at FROM delete_markers WHERE id = ?) = ${NEXT_STAMP})`,
    params: [sourceId, marker.id, now],
  };
  return [
    guardedMarkerStatement(marker, now, `FROM ${table} WHERE id = ? AND (${guard.sql})`, [
      sourceId,
      ...guard.params,
    ]),
    ...statements.map((statement) => gatedUpsert(statement, begun)),
  ];
}

/** `gated`, also for an upsert: its guard goes before ON CONFLICT, where no value is bound. */
export function gatedUpsert(statement: Statement, guard: SqlFragment): Statement {
  const at = statement.sql.indexOf('ON CONFLICT');
  if (at < 0) return gated(statement, guard);
  const head = gated({ ...statement, sql: statement.sql.slice(0, at) }, guard);
  return { ...head, sql: `${head.sql} ${statement.sql.slice(at)}` };
}

/**
 * The stamp that a merge planned at `now` gives the source's marker, or null when the source is gone.
 * Read it AFTER the plan: an edit between the two holds the merge back anyway.
 */
export async function mergeStamp(
  client: ReadClient,
  table: MergeTable,
  sourceId: string,
  now: UtcMillis,
): Promise<number | null> {
  const [row] = await client.query<{ stamp: number }>(
    `SELECT ${NEXT_STAMP} AS stamp FROM ${table} WHERE id = ?`,
    [now, sourceId],
  );
  return row?.stamp ?? null;
}

/**
 * True once the merge with this `stamp` was written. A source that is gone for another reason, also
 * by another merge, does not count.
 */
export async function mergeLanded(
  client: ReadClient,
  table: MergeTable,
  sourceId: string,
  stamp: number | null,
): Promise<boolean> {
  const [row] = await client.query<{ deleted_at: number }>(
    'SELECT deleted_at FROM delete_markers WHERE id = ?',
    [sourceMarker(table, sourceId, 0 as UtcMillis).id],
  );
  return row?.deleted_at === stamp;
}
