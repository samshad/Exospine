import type { Migration } from './migrate';
import { syncTriggers } from './sync-triggers';

/**
 * The 16 synced tables as they are at this migration, each with the key of a row's item. Written
 * out here because a migration never changes: a later migration calls `syncTriggers` for a new
 * table, and again for a table it makes anew, since dropping a table drops its triggers. A Transfer
 * is one item, so its halves go by their group.
 */
const ITEMS: readonly (readonly [string, (row: string) => string])[] = [
  ['books', (row) => `${row}.id`],
  ['accounts', (row) => `${row}.id`],
  ['synced_settings', (row) => `${row}.key`],
  ['categories', (row) => `${row}.id`],
  ['entries', (row) => `COALESCE(${row}.transfer_group, ${row}.id)`],
  ['saved_titles', (row) => `${row}.id`],
  ['recently_deleted', (row) => `${row}.id`],
  ['delete_markers', (row) => `${row}.id`],
  ['custom_currencies', (row) => `${row}.id`],
  ['budgets', (row) => `${row}.id`],
  ['budget_category_limits', (row) => `${row}.budget_id || ':' || ${row}.category_id`],
  ['goals', (row) => `${row}.id`],
  ['loans', (row) => `${row}.id`],
  ['tax_rates', (row) => `${row}.id`],
  ['saved_reports', (row) => `${row}.id`],
  ['tax_filings', (row) => `${row}.id`],
];

/**
 * What waits for upload. Both tables stay on the Device. The triggers act only while
 * `sync_state` holds `recording`, so a Device that never joined Sync stores nothing. A change of an
 * item's key marks the old item and the new one.
 */
export const migration0520SyncState: Migration = {
  id: '0520-sync-state',
  statements: [
    `CREATE TABLE sync_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )`,
    `CREATE TABLE sync_changes (
      table_name TEXT NOT NULL,
      item_key TEXT NOT NULL,
      seq INTEGER NOT NULL,
      auto INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (table_name, item_key)
    )`,
    ...ITEMS.flatMap(([table, item]) => syncTriggers(table, item)),
  ],
};
