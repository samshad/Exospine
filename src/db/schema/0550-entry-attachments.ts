import type { Migration } from './migrate';
import { syncTriggers } from './sync-triggers';

/**
 * The files of Entries: a row names a file in Drive and the Entry it belongs to. No SQL foreign
 * keys: a row stays when its Entry goes, and shows again when the Entry comes back.
 */
export const migration0550EntryAttachments: Migration = {
  id: '0550-entry-attachments',
  statements: [
    `CREATE TABLE IF NOT EXISTS entry_attachments (
      id TEXT PRIMARY KEY,
      entry_id TEXT NOT NULL,
      drive_file_id TEXT NOT NULL,
      file_name TEXT NOT NULL,
      media_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS entry_attachments_by_entry ON entry_attachments(entry_id)`,
    ...syncTriggers('entry_attachments', (row) => `${row}.id`),
  ],
};
