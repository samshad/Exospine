import type { RecentlyDeletedItem, UtcMillis } from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import { guardedBackStatements } from './restore-guards';
import { type SqlFragment, wherePart } from './sql-fragment';

/** An Undo refused because what it brings back no longer fits: nothing was written. */
export class RefusedUndoError extends StorageError {
  constructor() {
    super(new Error('The item cannot be restored now.'));
  }
}

/** The lists that the check of an item compares it with. */
const COMPARED = {
  book: ['books'],
  category: ['categories'],
  'tax-rate': ['tax_rates'],
  'saved-report': ['saved_reports'],
  'tax-filing': ['tax_filings', 'books'],
} as const;

type Table = (typeof COMPARED)[keyof typeof COMPARED][number] | 'budgets';

/** No row was added to the table or changed since now; a row that leaves does not count. */
export async function noNewRow(client: ReadClient, table: Table): Promise<SqlFragment> {
  const rows = await client.query<{ id: string; updated_at: number }>(
    `SELECT id, updated_at FROM ${table}`,
  );
  return {
    sql: `NOT EXISTS (SELECT 1 FROM ${table}
      WHERE (id, updated_at) NOT IN (SELECT k.key, k.value FROM json_each(?) k))`,
    params: [JSON.stringify(Object.fromEntries(rows.map((row) => [row.id, row.updated_at])))],
  };
}

/** Read it BEFORE the check of the item: a row saved after this holds the Restore back. */
export async function readCompared(
  client: ReadClient,
  { itemType, payload }: RecentlyDeletedItem,
): Promise<SqlFragment> {
  const tables: readonly Table[] =
    itemType in COMPARED ? COMPARED[itemType as keyof typeof COMPARED] : [];
  const parts = tables.map((table) => noNewRow(client, table));
  if (payload.type === 'category' && payload.limits.length > 0) {
    // What its limits are converted by: the Budgets and their live limits. Kept out of the main chunk.
    const { limitsAsRead } = await import('./category-limits-back');
    parts.push(noNewRow(client, 'budgets'), limitsAsRead(client, payload.limits));
  }
  return wherePart({ sql: '1', params: [] }, ...(await Promise.all(parts)));
}

/** The main Category it goes under is there, still a main one and of the same Kind. */
const parentFits = ({ payload }: RecentlyDeletedItem): SqlFragment | null =>
  payload.type !== 'category' || payload.category.parentId === null
    ? null
    : {
        sql: `EXISTS (SELECT 1 FROM categories WHERE id = ? AND parent_id IS NULL AND kind = ?)`,
        params: [payload.category.parentId, payload.category.kind],
      };

/** One item of another kind than Entry or Transfer back, whole or not at all. */
export const guardedRowRestoreStatements = (
  item: RecentlyDeletedItem,
  now: UtcMillis,
  compared: SqlFragment,
): Statement[] =>
  guardedBackStatements(
    [item],
    now,
    wherePart(
      {
        sql: 'EXISTS (SELECT 1 FROM recently_deleted WHERE id = ? AND ? = updated_at)',
        params: [item.id, item.updatedAt],
      },
      parentFits(item),
      compared,
    ),
  );
