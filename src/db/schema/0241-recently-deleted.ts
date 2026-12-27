import type { Migration } from './migrate';

/**
 * The Recently Deleted bin and the Delete Markers (ADR 0019, 0020; 02 §5.2.5). No foreign keys:
 * a bin item keeps its own snapshot, so it never depends on a live row.
 */
export const migration0241RecentlyDeleted: Migration = {
  id: '0241-recently-deleted',
  statements: [
    `CREATE TABLE IF NOT EXISTS recently_deleted (
      id TEXT PRIMARY KEY,
      group_id TEXT NOT NULL,
      item_type TEXT NOT NULL,
      item_id TEXT NOT NULL,
      rows_json TEXT NOT NULL,
      title TEXT NOT NULL,
      amount_minor INTEGER,
      currency TEXT,
      entry_date TEXT,
      account_ids TEXT NOT NULL DEFAULT '[]',
      category_ids TEXT NOT NULL DEFAULT '[]',
      book_ids TEXT NOT NULL DEFAULT '[]',
      deleted_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS delete_markers (
      id TEXT PRIMARY KEY,
      table_name TEXT NOT NULL,
      row_id TEXT NOT NULL,
      deleted_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS recently_deleted_by_group ON recently_deleted(group_id)`,
    `CREATE INDEX IF NOT EXISTS recently_deleted_by_deleted_at ON recently_deleted(deleted_at DESC)`,
    `CREATE INDEX IF NOT EXISTS delete_markers_by_row ON delete_markers(table_name, row_id)`,
  ],
};
