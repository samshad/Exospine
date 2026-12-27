import type { DeleteMarker, MarkerTable, UtcMillis } from '@/domain';

import type { SqlValue, Statement } from '../client/db-client';
import { NEXT_STAMP, type SqlFragment } from './sql-fragment';
import { MARKER_COLUMNS } from './table-columns';

/** The SQL that gives a row's marker Row ID: a limit has no `id`, so its Budget and Category stand in. */
export function rowKeySql(table: MarkerTable): string {
  return table === 'budget_category_limits' ? `budget_id || ':' || category_id` : 'id';
}

const markerParams = (marker: DeleteMarker): SqlValue[] => [
  marker.id,
  marker.tableName,
  marker.rowId,
  marker.deletedAt,
  marker.deletedAt,
  marker.deletedAt,
];

/** Proof that a row was removed on purpose. Markers are never removed (02 §5.2.5). */
export function insertMarkerStatement(marker: DeleteMarker): Statement {
  return {
    sql: `INSERT OR REPLACE INTO delete_markers (${MARKER_COLUMNS.join(', ')})
      VALUES (?, ?, ?, ?, ?, ?)`,
    params: markerParams(marker),
  };
}

/** The Delete Marker `id` was written: true for good, because markers are never removed. */
export const markerStands = (id: string): SqlFragment => ({
  sql: 'EXISTS (SELECT 1 FROM delete_markers WHERE id = ?)',
  params: [id],
});

/** The same marker, stamp and all, written only while `guard` holds. */
export function insertMarkerWhenStatement(marker: DeleteMarker, guard: SqlFragment): Statement {
  return {
    sql: `INSERT OR REPLACE INTO delete_markers (${MARKER_COLUMNS.join(', ')})
      SELECT ?, ?, ?, ?, ?, ? WHERE ${guard.sql}`,
    params: [...markerParams(marker), ...guard.params],
  };
}

/**
 * The marker for a row that is about to be removed, written only while that row still matches
 * `fromWhere` (`FROM <table> WHERE ...`, with `?` values in `fromParams`). It is stamped in SQL
 * from the row's own `updated_at` (`NEXT_STAMP`), so a row changed by a late edit is never
 * marked with a stale stamp. Only `id`, `tableName` and `rowId` of the marker are used.
 */
export function guardedMarkerStatement(
  marker: Pick<DeleteMarker, 'id' | 'tableName' | 'rowId'>,
  now: UtcMillis,
  fromWhere: string,
  fromParams: readonly SqlValue[],
): Statement {
  return {
    sql: `INSERT OR REPLACE INTO delete_markers (${MARKER_COLUMNS.join(', ')})
      SELECT ?, ?, ?, ${NEXT_STAMP}, ${NEXT_STAMP}, ${NEXT_STAMP}
      ${fromWhere}`,
    params: [marker.id, marker.tableName, marker.rowId, now, now, now, ...fromParams],
  };
}
