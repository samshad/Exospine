import {
  type AccountId,
  type BookScope,
  type CivilDate,
  compareWaiting,
  type DateRange,
  type Entry,
  type ScheduleKind,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { scopeFragment } from './book-scope-sql';
import { type EntryRow, rowToEntry } from './entry-row';
import { ENTRY_SELECT_COLUMNS } from './filtered-entries';
import { DUE_DATE, placeholders, SCHEDULED, type SqlFragment, wherePart } from './sql-fragment';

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
  if (query.kinds !== null && query.kinds.length === 0) return [];
  const matched = await readEntries(client, [
    SCHEDULED,
    scopeFragment(query.scope),
    query.dueBy === null ? null : { sql: `${DUE_DATE} <= ?`, params: [query.dueBy] },
    query.kinds === null
      ? null
      : { sql: `e.schedule_kind IN (${placeholders(query.kinds.length)})`, params: query.kinds },
    query.accountId === null ? null : { sql: 'e.account_id = ?', params: [query.accountId] },
  ]);
  const have = new Set(matched.map((entry) => entry.id));
  const groups = [
    ...new Set(
      matched.flatMap((entry) => (entry.transferGroup === null ? [] : [entry.transferGroup])),
    ),
  ];
  const partners =
    groups.length === 0
      ? []
      : await readEntries(client, [
          SCHEDULED,
          { sql: `e.transfer_group IN (${placeholders(groups.length)})`, params: groups },
        ]);
  return [...matched, ...partners.filter((entry) => !have.has(entry.id))].sort(compareWaiting);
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
