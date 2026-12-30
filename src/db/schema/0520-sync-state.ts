import type { Migration } from './migrate';

/**
 * The 16 synced tables as they are at this migration, each with the key of a row's item. Written
 * out here because a migration never changes: a later table needs triggers of its own, and so does
 * a table that a later migration makes anew, since dropping a table drops its triggers. A Transfer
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
 * Raises `seq` and notes the item as changed, with `auto` 0. No `OR REPLACE` or `OR IGNORE`:
 * inside a trigger the conflict rule of the outer statement wins.
 */
function note(table: string, item: string, when = '1'): string {
  return `
    UPDATE sync_state SET value = CAST(value AS INTEGER) + 1 WHERE key = 'seq' AND ${when};
    INSERT INTO sync_state (key, value) SELECT 'seq', '1'
      WHERE NOT EXISTS (SELECT 1 FROM sync_state WHERE key = 'seq') AND ${when};
    DELETE FROM sync_changes WHERE table_name = '${table}' AND item_key = ${item} AND ${when};
    INSERT INTO sync_changes (table_name, item_key, seq, auto)
      SELECT '${table}', ${item}, CAST(value AS INTEGER), 0 FROM sync_state
      WHERE key = 'seq' AND ${when};`;
}

function trigger(table: string, event: 'INSERT' | 'UPDATE' | 'DELETE', body: string): string {
  return `CREATE TRIGGER sync_${table}_${event.toLowerCase()} AFTER ${event} ON ${table}
    WHEN EXISTS (SELECT 1 FROM sync_state WHERE key = 'recording')
    BEGIN${body}
    END`;
}

/**
 * What waits for upload (ADR 0062). Both tables stay on the Device. The triggers act only while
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
    ...ITEMS.flatMap(([table, item]) => [
      trigger(table, 'INSERT', note(table, item('NEW'))),
      trigger(
        table,
        'UPDATE',
        note(table, item('OLD'), `${item('OLD')} IS NOT ${item('NEW')}`) + note(table, item('NEW')),
      ),
      trigger(table, 'DELETE', note(table, item('OLD'))),
    ]),
  ],
};
