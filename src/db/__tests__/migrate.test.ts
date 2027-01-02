// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';

import { GOAL_COLUMNS, LOAN_COLUMNS } from '../repositories/table-columns';
import type { DbClient } from '../client/db-client';
import { migrate, type Migration } from '../schema/migrate';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;

afterEach(async () => {
  await client.close();
});

const tableNames = async () =>
  (
    await client.query<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
  ).map((row) => row.name);

describe('migrate with the real migration list', () => {
  it('creates every table and seeds Home', async () => {
    client = await createMemoryClient();
    const result = await migrate(client);

    expect(result).toEqual({
      ok: true,
      value: [
        '0100-core',
        '0210-entries-categories',
        '0230-saved-titles',
        '0240-entry-indexes',
        '0241-recently-deleted',
        '0270-custom-currencies',
        '0320-budgets',
        '0330-goals-loans',
        '0331-loan-target-date',
        '0332-goal-takes-out',
        '0333-loan-interest',
        '0410-tax-rates',
        '0430-saved-reports',
        '0440-tax-filings',
        '0441-tax-filing-figures',
        '0442-entry-tax-filing',
        '0520-sync-state',
        '0550-entry-attachments',
      ],
    });
    expect(await tableNames()).toEqual([
      'accounts',
      'books',
      'budget_category_limits',
      'budgets',
      'categories',
      'custom_currencies',
      'delete_markers',
      'device_preferences',
      'entries',
      'entry_attachments',
      'goals',
      'loans',
      'recently_deleted',
      'saved_reports',
      'saved_titles',
      'schema_migrations',
      'sync_changes',
      'sync_state',
      'synced_settings',
      'tax_filings',
      'tax_rates',
    ]);
    expect(await client.query('SELECT id, name, kind, is_default FROM books')).toEqual([
      { id: 'home', name: 'Home', kind: 'personal', is_default: 1 },
    ]);
    expect(await client.query('PRAGMA user_version')).toEqual([{ user_version: 1 }]);
  });

  it('creates goals and loans complete, with stamps and no foreign keys', async () => {
    client = await createMemoryClient();
    await migrate(client);
    for (const [table, columns] of [
      ['goals', GOAL_COLUMNS],
      ['loans', LOAN_COLUMNS],
    ] as const) {
      const info = await client.query<{ name: string }>(`PRAGMA table_info(${table})`);
      expect(info.map((column) => column.name)).toEqual([...columns]);
      expect(await client.query(`PRAGMA foreign_key_list(${table})`)).toEqual([]);
    }
  });

  it('gives saved_titles its columns', async () => {
    client = await createMemoryClient();
    await migrate(client);
    const columns = await client.query<{ name: string }>('PRAGMA table_info(saved_titles)');

    expect(columns.map((column) => column.name)).toEqual([
      'id',
      'pattern',
      'match_mode',
      'category_id',
      'subcategory_id',
      'sort_order',
      'created_at',
      'updated_at',
    ]);
  });

  it('changes nothing when run a second time', async () => {
    client = await createMemoryClient();
    await migrate(client);
    const second = await migrate(client);

    expect(second).toEqual({ ok: true, value: [] });
    expect(await client.query('SELECT COUNT(*) AS n FROM books')).toEqual([{ n: 1 }]);
    expect(await client.query('SELECT id FROM schema_migrations')).toEqual([
      { id: '0100-core' },
      { id: '0210-entries-categories' },
      { id: '0230-saved-titles' },
      { id: '0240-entry-indexes' },
      { id: '0241-recently-deleted' },
      { id: '0270-custom-currencies' },
      { id: '0320-budgets' },
      { id: '0330-goals-loans' },
      { id: '0331-loan-target-date' },
      { id: '0332-goal-takes-out' },
      { id: '0333-loan-interest' },
      { id: '0410-tax-rates' },
      { id: '0430-saved-reports' },
      { id: '0440-tax-filings' },
      { id: '0441-tax-filing-figures' },
      { id: '0442-entry-tax-filing' },
      { id: '0520-sync-state' },
      { id: '0550-entry-attachments' },
    ]);
  });

  it('runs 0241 after 0240, with its columns and indexes and no foreign keys', async () => {
    client = await createMemoryClient();
    const result = await migrate(client);
    const ran = result.ok ? result.value : [];
    expect(ran.indexOf('0241-recently-deleted')).toBe(ran.indexOf('0240-entry-indexes') + 1);

    const names = async (table: string) =>
      (await client.query<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name);
    expect(await names('recently_deleted')).toEqual([
      'id',
      'group_id',
      'item_type',
      'item_id',
      'rows_json',
      'title',
      'amount_minor',
      'currency',
      'entry_date',
      'account_ids',
      'category_ids',
      'book_ids',
      'deleted_at',
      'created_at',
      'updated_at',
    ]);
    expect(await names('delete_markers')).toEqual([
      'id',
      'table_name',
      'row_id',
      'deleted_at',
      'created_at',
      'updated_at',
    ]);
    const indexes = await client.query<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'index'
        AND name IN ('recently_deleted_by_group', 'recently_deleted_by_deleted_at', 'delete_markers_by_row')
        ORDER BY name`,
    );
    expect(indexes.map((i) => i.name)).toEqual([
      'delete_markers_by_row',
      'recently_deleted_by_deleted_at',
      'recently_deleted_by_group',
    ]);
    expect(await client.query('PRAGMA foreign_key_list(recently_deleted)')).toEqual([]);
    expect(await client.query('PRAGMA foreign_key_list(delete_markers)')).toEqual([]);
  });

  it('refuses a database that records a migration this app does not know', async () => {
    client = await createMemoryClient();
    await migrate(client);
    await client.transaction([
      {
        sql: 'INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)',
        params: ['9999-future', 1],
      },
    ]);

    expect(await migrate(client)).toEqual({
      ok: false,
      error: { code: 'newer-schema', detail: 'unknown migration 9999-future' },
    });
  });

  it('refuses a newer format version', async () => {
    client = await createMemoryClient();
    await client.query('PRAGMA user_version = 2');

    expect(await migrate(client)).toEqual({
      ok: false,
      error: { code: 'newer-schema', detail: 'database format 2, app supports 1' },
    });
  });
});

describe('migrate bookkeeping', () => {
  it('stamps each migration with the device clock', async () => {
    client = await createMemoryClient();
    const before = Date.now();
    await migrate(client);

    const [row] = await client.query<{ applied_at: number }>(
      'SELECT applied_at FROM schema_migrations',
    );
    expect(row?.applied_at).toBeGreaterThanOrEqual(before);
  });
});

describe('migrate ordering', () => {
  const create = (id: string, table: string): Migration => ({
    id,
    statements: [`CREATE TABLE ${table} (id TEXT PRIMARY KEY)`],
  });

  it('applies pending migrations in id order, whatever the list order', async () => {
    client = await createMemoryClient();
    const result = await migrate(client, [create('0300-c', 'c'), create('0100-a', 'a')]);

    expect(result).toEqual({ ok: true, value: ['0100-a', '0300-c'] });
  });

  it('still applies a migration that lands later with a lower id', async () => {
    client = await createMemoryClient();
    await migrate(client, [create('0300-c', 'c')]);
    const result = await migrate(client, [create('0300-c', 'c'), create('0200-b', 'b')]);

    expect(result).toEqual({ ok: true, value: ['0200-b'] });
    expect(await tableNames()).toContain('b');
    const ids = await client.query<{ id: string }>('SELECT id FROM schema_migrations ORDER BY id');
    expect(ids.map((row) => row.id)).toEqual(['0200-b', '0300-c']);
  });

  it('rolls a failing migration back and does not record it', async () => {
    client = await createMemoryClient();
    const broken: Migration = {
      id: '0100-broken',
      statements: ['CREATE TABLE half (id TEXT)', 'NOT SQL AT ALL'],
    };

    const result = await migrate(client, [broken]);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('migration-failed');
      expect(result.error.detail).toMatch(/syntax error/);
    }
    expect(await tableNames()).toEqual(['schema_migrations']);
  });
});
