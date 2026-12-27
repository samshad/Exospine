import { HOME_BOOK_SQL } from './home-book';
import type { Migration } from './migrate';

/** The four M1 tables. No foreign keys: Sync can deliver rows in any order. */
export const migration0100Core: Migration = {
  id: '0100-core',
  statements: [
    `CREATE TABLE books (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      colour INTEGER,
      icon TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_default INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    HOME_BOOK_SQL,
    `CREATE TABLE accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      account_type TEXT NOT NULL DEFAULT 'other',
      last4 TEXT,
      currency TEXT NOT NULL,
      default_book_id TEXT,
      colour INTEGER,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_default INTEGER NOT NULL DEFAULT 0,
      is_closed INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE synced_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE device_preferences (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`,
  ],
};
