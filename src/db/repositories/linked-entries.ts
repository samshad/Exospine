import { ALL_BOOKS_SCOPE } from '@/domain';
import type { ReadClient } from '../client/db-client';
import { scopeOnlyContext } from './entry-filter-sql';
import { type SortCursor, sortSql } from './entry-sort-sql';
import { type FilteredPage, keysetPage } from './filtered-entries';
import { type SqlFragment, wherePart } from './sql-fragment';

/** The Entry column that links a row to the item whose page lists it. */
export type EntryLinkColumn = 'goal_id' | 'loan_id';

/** Newest first, as every linked list reads. */
export const LINKED_ENTRY_SORT = sortSql('newest', scopeOnlyContext(ALL_BOOKS_SCOPE));

/**
 * The half of a linked Transfer a Goal counts and lists, over `entries e`: the outgoing half when
 * it takes out, else the incoming one (ADR 0057). The only SQL form of that rule.
 */
export const GOAL_TRANSFER_HALF = `e.direction = CASE WHEN e.goal_takes_out = 1 THEN 'outflow' ELSE 'inflow' END`;

/** The half of a linked Transfer each item lists. A Loan's is always the incoming one. */
const TRANSFER_HALF: Record<EntryLinkColumn, string> = {
  goal_id: GOAL_TRANSFER_HALF,
  loan_id: `e.direction = 'inflow'`,
};

/** Every Entry linked to one item, a Transfer once by one half; the list, its count and Select all share it. */
export function linkedEntriesWhere(link: EntryLinkColumn, id: string): SqlFragment {
  return wherePart({
    sql: `e.${link} = ? AND (e.kind <> 'transfer' OR ${TRANSFER_HALF[link]})`,
    params: [id],
  });
}

/** One keyset page of the Entries linked to a Goal or a Loan (Posted, Scheduled, Skipped), newest first. */
export function listLinkedEntriesPage(
  client: ReadClient,
  link: EntryLinkColumn,
  id: string,
  cursor: SortCursor | null,
): Promise<FilteredPage> {
  return keysetPage(client, '', linkedEntriesWhere(link, id), LINKED_ENTRY_SORT, cursor);
}

/** How many Entries are linked to one item: what its list shows, counted in one read (a Goal's or a Loan's count line). */
export async function countLinkedEntries(
  client: ReadClient,
  link: EntryLinkColumn,
  id: string,
): Promise<number> {
  const where = linkedEntriesWhere(link, id);
  const rows = await client.query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM entries e WHERE ${where.sql}`,
    [...where.params],
  );
  return rows[0]?.n ?? 0;
}
