import type { Migration } from './migrate';

/** The Saved Titles table (02 §2.17). No foreign keys, no seed rows, no index. */
export const migration0230SavedTitles: Migration = {
  id: '0230-saved-titles',
  statements: [
    `CREATE TABLE saved_titles (
      id TEXT PRIMARY KEY,
      pattern TEXT NOT NULL,
      match_mode TEXT NOT NULL DEFAULT 'contains',
      category_id TEXT NOT NULL,
      subcategory_id TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
  ],
};
