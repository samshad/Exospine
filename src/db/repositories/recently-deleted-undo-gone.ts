import type { ReadClient } from '../client/db-client';
import { ROW_TABLES } from './recently-deleted-undo-group';

/**
 * How many items of one delete action are gone for good, told by their Delete Markers
 * `recently_deleted:<group id>:<item id>` (`binItemId`; a Transfer is one item). 0 when the group
 * still has an item in Recently Deleted, or one of them came back or was deleted again, and when
 * no marker tells (the expiry purge writes none).
 */
export async function countGoneForGood(client: ReadClient, groupId: string): Promise<number> {
  const prefix = `recently_deleted:${groupId}:`;
  const rows = Object.values(ROW_TABLES)
    .map((table) => `OR EXISTS (SELECT 1 FROM ${table} WHERE id = m.item)`)
    .join(' ');
  const [found] = await client.query<{ n: number; there: number }>(
    `SELECT COUNT(*) AS n,
        EXISTS (SELECT 1 FROM recently_deleted WHERE group_id = ?)
        OR COALESCE(MAX(
          EXISTS (SELECT 1 FROM entries WHERE id = m.item OR transfer_group = m.item)
          OR m.item IN (SELECT item_id FROM recently_deleted)
          ${rows}), 0) AS there
      FROM (SELECT substr(id, length(?) + 1) AS item FROM delete_markers
        WHERE id > ? AND id < ?) m`,
    // ';' follows ':', so the range holds exactly the ids that start with the prefix.
    [groupId, prefix, prefix, `${prefix.slice(0, -1)};`],
  );
  return found?.there === 0 ? found.n : 0;
}
