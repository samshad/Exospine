import { type DeleteBundle, isExpired, type RecentlyDeletedItem, type UtcMillis } from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { insertMarkerStatement } from './marker-statements';
import { BIN_SELECT, type BinRow, rowToItem } from './recently-deleted-row';
import { insertItemStatement, removeRowsStatements } from './recently-deleted-statements';

/** One bin item, or null when it is gone. */
export async function getBinItem(
  client: ReadClient,
  itemId: string,
): Promise<RecentlyDeletedItem | null> {
  const rows = await client.query<BinRow>(
    `SELECT ${BIN_SELECT} FROM recently_deleted WHERE id = ?`,
    [itemId],
  );
  const row = rows[0];
  return row === undefined ? null : rowToItem(row);
}

/** None of these items is in the bin any more, whoever took it out. */
export async function haveLeftBin(
  client: ReadClient,
  itemIds: readonly string[],
): Promise<boolean> {
  const rows = await client.query(
    `SELECT 1 FROM json_each(?) k CROSS JOIN recently_deleted r ON r.id = k.value LIMIT 1`,
    [JSON.stringify(itemIds)],
  );
  return rows.length === 0;
}

/** The items of one delete action that are still in the bin. */
export async function getGroupItems(
  client: ReadClient,
  groupId: string,
): Promise<RecentlyDeletedItem[]> {
  const rows = await client.query<BinRow>(
    `SELECT ${BIN_SELECT} FROM recently_deleted WHERE group_id = ? ORDER BY deleted_at DESC, id DESC`,
    [groupId],
  );
  return rows.flatMap((row) => rowToItem(row) ?? []);
}

/**
 * One delete action: the rows leave their table, each item enters the bin and each removed row
 * gets its marker. Builds from rows the caller already loaded, so it reads nothing.
 */
export function deleteBundleStatements(bundle: DeleteBundle): Statement[] {
  return [
    ...bundle.items.flatMap((item) => [...removeRowsStatements(item), insertItemStatement(item)]),
    ...bundle.markers.map(insertMarkerStatement),
  ];
}

/** Every item in the bin, newest first, expired or not (the purge and Empty now work on all). */
export async function listAllBinItems(client: ReadClient): Promise<RecentlyDeletedItem[]> {
  const rows = await client.query<BinRow>(
    `SELECT ${BIN_SELECT} FROM recently_deleted ORDER BY deleted_at DESC, id DESC`,
  );
  return rows.flatMap((row) => rowToItem(row) ?? []);
}

/** The bin, newest first; items older than `days` are hidden (the purge removes them later). */
export async function listRecentlyDeleted(
  client: ReadClient,
  now: UtcMillis,
  days: number,
): Promise<RecentlyDeletedItem[]> {
  return (await listAllBinItems(client)).filter((item) => !isExpired(item, days, now));
}
