import {
  type AccountId,
  type BookScope,
  type CivilDate,
  compareWaiting,
  type DateRange,
  type Entry,
  idBaseOf,
  type NextStates,
  type ScheduleKind,
  type UtcMillis,
  utcMillis,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { scopeFragment } from './book-scope-sql';
import { type EntryRow, rowToEntry } from './entry-row';
import { ENTRY_SELECT_COLUMNS } from './filtered-entries';
import { DUE_DATE, placeholders, SCHEDULED, type SqlFragment, wherePart } from './sql-fragment';
import { withTransferPartners } from './transfer-partners';

/** Which waiting Entries to list: Book scope, a last Due date, kinds and an Account; null is no limit. */
export interface WaitingQuery {
  readonly scope: BookScope;
  readonly dueBy: CivilDate | null;
  readonly kinds: readonly ScheduleKind[] | null;
  readonly accountId: AccountId | null;
}

function readEntries(
  client: ReadClient,
  parts: readonly (SqlFragment | null)[],
  orderBy = '',
): Promise<Entry[]> {
  const where = wherePart(...parts);
  return client
    .query<EntryRow>(`SELECT ${ENTRY_SELECT_COLUMNS} FROM entries e WHERE ${where.sql}${orderBy}`, [
      ...where.params,
    ])
    .then((rows) => rows.flatMap((row) => rowToEntry(row) ?? []));
}

/**
 * Entries waiting to be paid (`status = 'scheduled'`), narrowed by `query`, plus the other half of
 * every matching Transfer even outside the scope, Account or kinds, so a Transfer always comes as
 * a pair. Ordered by Due date, then occurred date, then id (02 §4.10.1).
 */
export async function listWaitingEntries(
  client: ReadClient,
  query: WaitingQuery,
): Promise<Entry[]> {
  if (query.kinds?.length === 0) return [];
  const matched = await readEntries(client, [
    SCHEDULED,
    scopeFragment(query.scope),
    query.dueBy === null ? null : { sql: `${DUE_DATE} <= ?`, params: [query.dueBy] },
    query.kinds === null
      ? null
      : { sql: `e.schedule_kind IN (${placeholders(query.kinds.length)})`, params: query.kinds },
    query.accountId === null ? null : { sql: 'e.account_id = ?', params: [query.accountId] },
  ]);
  const found = await withTransferPartners(
    matched,
    (entry) => entry.transferGroup,
    (groups) =>
      readEntries(client, [
        SCHEDULED,
        { sql: `e.transfer_group IN (${placeholders(groups.length)})`, params: groups },
      ]),
  );
  return found.sort(compareWaiting);
}

/**
 * What is stored under every occurrence id `<base>_n<number>` of the rows `ids`: the row, and the
 * newest Delete Marker. All numbers, not the next one alone, because an Auto-pay run walks on. Each
 * base is one range of the id index.
 */
export async function readNextStates(
  client: ReadClient,
  ids: readonly string[],
): Promise<NextStates> {
  const bases = JSON.stringify([...new Set(ids.map(idBaseOf))]);
  // '_o' is the first text after every id that starts with the base and '_n'.
  const inRange = (column: string) => `${column} > k.value || '_n' AND ${column} < k.value || '_o'`;
  const rows = await client.query<{ id: string; stored: number; marker_at: number | null }>(
    `SELECT e.id AS id, 1 AS stored, NULL AS marker_at
       FROM json_each(?) k CROSS JOIN entries e ON ${inRange('e.id')}
     UNION ALL
     SELECT m.row_id, 0, m.deleted_at
       FROM json_each(?) k CROSS JOIN delete_markers m
       ON m.table_name = 'entries' AND ${inRange('m.row_id')}`,
    [bases, bases],
  );
  const states = new Map<string, { stored: boolean; markerAt: UtcMillis | null }>();
  for (const row of rows) {
    const found = states.get(row.id) ?? { stored: false, markerAt: null };
    const at = row.marker_at === null ? null : utcMillis(row.marker_at);
    states.set(row.id, {
      stored: found.stored || row.stored === 1,
      markerAt: at !== null && at > (found.markerAt ?? 0) ? at : found.markerAt,
    });
  }
  return states;
}

/** The Posted and Skipped rows occurring in `range` (both ends included), in the Book scope. */
export function listMonthRows(
  client: ReadClient,
  range: DateRange,
  scope: BookScope,
): Promise<Entry[]> {
  return readEntries(
    client,
    [
      { sql: "e.status IN ('posted', 'skipped')", params: [] },
      scopeFragment(scope),
      { sql: 'e.occurred_on >= ? AND e.occurred_on <= ?', params: [range.from, range.to] },
    ],
    ' ORDER BY e.occurred_on, e.id',
  );
}
