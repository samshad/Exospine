import type { Entry, UtcMillis } from '@/domain';

import type { SqlValue, Statement } from '../client/db-client';
import { BIN_EXISTS } from './recently-deleted-row';
import { placeholders } from './sql-fragment';

/** The tables whose single row a bin item holds next to its Entries (a Goal, a Loan). */
type RowTable = 'goals' | 'loans';

/** Removes the item's own row, then each Entry (`removeEntry` makes the delete). */
export function removeRowWithEntriesStatements(
  table: RowTable,
  id: string,
  entries: readonly Entry[],
  removeEntry: (id: string) => Statement,
): Statement[] {
  return [
    { sql: `DELETE FROM ${table} WHERE id = ?`, params: [id] },
    ...entries.map((entry) => removeEntry(entry.id)),
  ];
}

/** The item's row back from its stored snapshot, only while the bin row exists and no live row has its id. */
function guardedRowStatement(
  table: RowTable,
  row: Record<string, SqlValue>,
  itemId: string,
  updatedAt: UtcMillis,
): Statement {
  const columns = Object.keys(row);
  return {
    sql: `INSERT INTO ${table} (${columns.join(', ')}, created_at, updated_at)
      SELECT ${placeholders(columns.length + 2)}
      WHERE ${BIN_EXISTS} AND NOT EXISTS (SELECT 1 FROM ${table} WHERE id = ?)`,
    params: [...Object.values(row), updatedAt, updatedAt, itemId, String(row.id)],
  };
}

/**
 * Puts the item's row back, then each Entry as stored (`insertEntry` makes the guarded insert,
 * stamped like the restore).
 */
export function reinsertRowWithEntriesStatements(
  table: RowTable,
  row: Record<string, SqlValue>,
  entries: readonly Entry[],
  itemId: string,
  updatedAt: UtcMillis,
  insertEntry: (entry: Entry) => Statement,
): Statement[] {
  return [guardedRowStatement(table, row, itemId, updatedAt), ...entries.map(insertEntry)];
}
