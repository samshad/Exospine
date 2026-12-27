import { type Entry, type EntryId, type UtcMillis, utcMillis } from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import {
  ENTRY_COLUMNS,
  ENTRY_EDIT_COLUMNS,
  ENTRY_SELECT,
  type EntryEditFields,
} from './entry-columns';
import { type EntryRow, entryParams, rowToEntry } from './entry-row';
import { placeholders, SET_STAMP, type SqlFragment } from './sql-fragment';

export const ENTRY_PAGE_SIZE = 200;

export function createEntryStatement(entry: Entry): Statement {
  return {
    sql: `INSERT INTO entries (${ENTRY_COLUMNS.join(', ')})
      VALUES (${placeholders(ENTRY_COLUMNS.length)})`,
    params: entryParams(entry),
  };
}

/**
 * Inserts an Entry only while `guard` holds (a `WHERE` condition) and no live row has its id, so a
 * late or repeated write adds nothing and does not fail on the primary key.
 */
export function insertEntryWhenStatement(entry: Entry, guard: SqlFragment): Statement {
  return {
    sql: `INSERT INTO entries (${ENTRY_COLUMNS.join(', ')})
      SELECT ${placeholders(ENTRY_COLUMNS.length)}
      WHERE (${guard.sql})
        AND NOT EXISTS (SELECT 1 FROM entries WHERE id = ?)`,
    params: [...entryParams(entry), ...guard.params, entry.id],
  };
}

/**
 * Writes only the listed fields; every other column stays as stored, so a background change to
 * one is never overwritten. One statement, so Amount and Equivalent land together.
 * The stamp never goes backwards: `updated_at = MAX(entry.updatedAt, stored + 1)`.
 */
export function updateEntryEditorFieldsStatement(entry: Entry, fields: EntryEditFields): Statement {
  const own = editedColumns(entry, fields);
  return {
    sql: `UPDATE entries SET ${own.map(({ column }) => `${column} = ?`).join(', ')}, ${SET_STAMP}
      WHERE id = ?`,
    params: [...own.map(({ value }) => value), entry.updatedAt, entry.id],
  };
}

/** The columns an edit writes, with their values. */
function editedColumns(entry: Entry, fields: EntryEditFields) {
  const params = entryParams(entry);
  return fields.map((field) => {
    const column = ENTRY_EDIT_COLUMNS[field];
    return { column, value: params[ENTRY_COLUMNS.indexOf(column)] ?? null };
  });
}

/** The row `e` holds the values of an edit. */
export function holdsEdit(entry: Entry, fields: EntryEditFields): SqlFragment {
  const own = editedColumns(entry, fields);
  return {
    sql: own.map(({ column }) => `e.${column} IS ?`).join(' AND '),
    params: own.map(({ value }) => value),
  };
}

/** The stamp of a stored Entry and whether it holds the values of an edit; null when it is gone. */
export async function readEdited(
  client: ReadClient,
  entry: Entry,
  fields: EntryEditFields,
): Promise<{ readonly stamp: UtcMillis; readonly holds: boolean } | null> {
  const { sql, params } = holdsEdit(entry, fields);
  const [row] = await client.query<{ updated_at: number; n: number }>(
    `SELECT e.updated_at, (${sql}) AS n FROM entries e WHERE e.id = ?`,
    [...params, entry.id],
  );
  return row === undefined ? null : { stamp: utcMillis(row.updated_at), holds: row.n === 1 };
}

export async function getEntry(client: ReadClient, id: EntryId): Promise<Entry | null> {
  const rows = await client.query<EntryRow>(`SELECT ${ENTRY_SELECT} FROM entries WHERE id = ?`, [
    id,
  ]);
  const row = rows[0];
  return row === undefined ? null : rowToEntry(row);
}

/** The Entries sharing a Transfer group, the out (From) half first. */
export async function getTransferHalves(client: ReadClient, group: string): Promise<Entry[]> {
  const rows = await client.query<EntryRow>(
    `SELECT ${ENTRY_SELECT} FROM entries WHERE transfer_group = ?
      ORDER BY CASE direction WHEN 'outflow' THEN 0 ELSE 1 END, id`,
    [group],
  );
  return rows.flatMap((row) => rowToEntry(row) ?? []);
}
