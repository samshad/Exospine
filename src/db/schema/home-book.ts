import type { DbClient } from '../client/db-client';

/**
 * The one statement that makes the built-in Home Book, used by migration 0100, "Clear this
 * Device", Restore and the repair at start. It never changes a Home that is there. `updated_at`
 * is 0, so that in Sync a Home that someone changed always wins over a re-made one.
 */
export const HOME_BOOK_SQL = `INSERT INTO books (id, name, kind, is_default, created_at, updated_at)
  SELECT 'home', 'Home', 'personal', 1, 0, 0
  WHERE NOT EXISTS (SELECT 1 FROM books WHERE id = 'home')`;

/**
 * Puts Home back on a Device that lost it. Never rejects: a failure, a full disk for one, must not
 * keep the app from opening, and the next start tries again.
 */
export async function repairHomeBook(client: DbClient): Promise<void> {
  try {
    await client.transaction([{ sql: HOME_BOOK_SQL }]);
  } catch {
    // The data is unchanged.
  }
}
