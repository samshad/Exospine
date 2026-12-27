import type { AccountId, CategoryId, CurrencyCode, Entry, EntryFilter, MatchRef } from '@/domain';
import { parseAccountId, parseCategoryId, parseCurrencyCode, parseEntryId } from '@/domain';

import type { ReadClient } from '../client/db-client';
import { ENTRY_PAGE_SIZE } from './entries-repository';
import { ENTRY_COLUMNS } from './entry-columns';
import { type EntryRow, rowToEntry } from './entry-row';
import { type FilterSqlContext, filterWhere } from './entry-filter-sql';
import { type SortCursor, type SortSql, sortSql } from './entry-sort-sql';
import { joinFragments, POSTED_ONLY, type SqlFragment, wherePart } from './sql-fragment';

export interface FilteredPage {
  entries: Entry[];
  /** Where the next page starts; null on the last page. */
  next: SortCursor | null;
}

export const ENTRY_SELECT_COLUMNS = ENTRY_COLUMNS.map((c) => `e.${c}`).join(', ');

/** Every currency some Entry uses, for Amount bounds and amount search. */
export async function currenciesInUse(client: ReadClient): Promise<CurrencyCode[]> {
  const rows = await client.query<{ currency: string }>(
    'SELECT DISTINCT currency FROM entries ORDER BY currency',
  );
  return rows.flatMap((row) => {
    const parsed = parseCurrencyCode(row.currency);
    return parsed.ok ? [parsed.value] : [];
  });
}

/**
 * One keyset page of 200 rows of `FROM entries e {joins} WHERE {where}` in `sort`, after `cursor`.
 * It reads two extra rows; when the first is the other half of a Transfer ending the page, the
 * page takes it too, so a matching pair is never split, and the second still tells whether another
 * page follows. Every keyset Entry page reads through this one.
 */
export async function keysetPage(
  client: ReadClient,
  joins: string,
  where: SqlFragment,
  sort: SortSql,
  cursor: SortCursor | null,
): Promise<FilteredPage> {
  const condition = wherePart(where, sort.after(cursor));
  const select = joinFragments([{ sql: ENTRY_SELECT_COLUMNS, params: [] }, sort.select], ', ');
  const sql = `SELECT ${select.sql} FROM entries e ${joins}
    WHERE ${condition.sql} ORDER BY ${sort.orderBy.sql} LIMIT ?`;
  const rows = await client.query<EntryRow>(sql, [
    ...select.params,
    ...condition.params,
    ...sort.orderBy.params,
    ENTRY_PAGE_SIZE + 2,
  ]);
  let shown = rows.slice(0, ENTRY_PAGE_SIZE);
  const extra = rows[ENTRY_PAGE_SIZE];
  const last = shown.at(-1);
  if (
    extra !== undefined &&
    last !== undefined &&
    last.transfer_group !== null &&
    extra.transfer_group === last.transfer_group
  ) {
    shown = [...shown, extra];
  }
  const tail = shown.at(-1);
  const next =
    rows.length > shown.length && tail !== undefined
      ? sort.columns.map((c) => tail[c] ?? null)
      : null;
  return { entries: shown.flatMap((row) => rowToEntry(row) ?? []), next };
}

/** One keyset page of 200 matches in the filter's sort (`keysetPage`). */
export async function listFilteredPage(
  client: ReadClient,
  f: EntryFilter,
  ctx: FilterSqlContext,
  cursor: SortCursor | null,
): Promise<FilteredPage> {
  const { joins, where } = filterWhere(f, ctx);
  return keysetPage(client, joins, wherePart(POSTED_ONLY, where), sortSql(f.sort, ctx), cursor);
}

/** The id and Transfer group of every match, in the filter's sort, loaded or not (for "Select all"). */
export async function listFilteredKeys(
  client: ReadClient,
  f: EntryFilter,
  ctx: FilterSqlContext,
): Promise<MatchRef[]> {
  const { joins, where } = filterWhere(f, ctx);
  const condition = wherePart(POSTED_ONLY, where);
  const sort = sortSql(f.sort, ctx);
  const sql = `SELECT e.id AS id, e.transfer_group AS transfer_group FROM entries e ${joins}
    WHERE ${condition.sql} ORDER BY ${sort.orderBy.sql}`;
  const rows = await client.query<{ id: string; transfer_group: string | null }>(sql, [
    ...condition.params,
    ...sort.orderBy.params,
  ]);
  return rows.flatMap((row) => {
    const id = parseEntryId(row.id);
    return id.ok ? [{ id: id.value, transferGroup: row.transfer_group }] : [];
  });
}

/**
 * The Account and Category of every Posted match, once each, so a closed Account or an archived
 * Category with Entries in the range still gets a Summary chip.
 */
export async function listUsedInRange(
  client: ReadClient,
  f: EntryFilter,
  ctx: FilterSqlContext,
): Promise<{ accountIds: AccountId[]; categoryIds: CategoryId[] }> {
  const { joins, where } = filterWhere(f, ctx);
  const condition = wherePart(POSTED_ONLY, where);
  const rows = await client.query<{ account_id: string | null; category_id: string | null }>(
    `SELECT DISTINCT e.account_id AS account_id, e.category_id AS category_id FROM entries e ${joins}
    WHERE ${condition.sql}`,
    [...condition.params],
  );
  const accounts = new Set<AccountId>();
  const categories = new Set<CategoryId>();
  for (const row of rows) {
    const account = parseAccountId(row.account_id ?? '');
    if (account.ok) accounts.add(account.value);
    const category = parseCategoryId(row.category_id ?? '');
    if (category.ok) categories.add(category.value);
  }
  return { accountIds: [...accounts], categoryIds: [...categories] };
}
