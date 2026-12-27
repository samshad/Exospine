import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  BACKUP_FORMAT_VERSION,
  type BackupData,
  canonicalizeBackupData,
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  MAX_BACKUP_BYTES,
  type SavedReport,
  type SavedReportId,
  SYNCED_BACKUP_TABLES,
  utcMillis,
  validateBackupEnvelope,
} from '@/domain';
import { RESTORE_FAILED_TEXT, RESTORE_SAFETY_BACKUP_TEXT } from '@/shared/lib/restore-clear-texts';
import { describe, expect, it } from 'vitest';

import { createSavedReportStatements } from '../repositories/saved-reports-repository';
import { listTaxFilings } from '../repositories/tax-filings-repository';
import { saveKeys } from '../save/save-keys';
import { buildBackupSnapshot, computeBackupChecksum } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { MIGRATIONS } from '../schema/migrations';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';

async function openReadyDatabase() {
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: createMemoryClient,
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  return result.database;
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

describe('snapshot backup and restore', () => {
  it('exports a valid ADR 0023 v1 snapshot with SHA-256 checksum excluding device_preferences', async () => {
    const db = await openReadyDatabase();
    await db.tracker.write(saveKeys.backupRestore, [
      {
        sql: "INSERT INTO device_preferences (key, value) VALUES ('onboardingDone', 'true')",
      },
      {
        sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('mainCurrency', 'USD', 100)",
      },
      {
        sql: `INSERT INTO accounts (id, name, account_type, currency, sort_order, is_default, is_closed, created_at, updated_at)
              VALUES ('acc-1', 'Cash', 'cash', 'USD', 0, 1, 0, 100, 100)`,
      },
      {
        sql: `INSERT INTO custom_currencies (id, code, name, symbol, exponent, created_at, updated_at)
              VALUES ('cc-1', 'XAU', 'Gold', 'Au', 2, 100, 100)`,
      },
    ]);

    const snapshot = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });

    expect(snapshot.formatVersion).toBe(BACKUP_FORMAT_VERSION);
    expect(snapshot.exportedAt).toBe(1_700_000_000_000);
    expect(snapshot.migrations).toEqual(MIGRATIONS.map((m) => m.id).sort());
    expect(Object.keys(snapshot.data).sort()).toEqual([...SYNCED_BACKUP_TABLES].sort());
    expect('device_preferences' in snapshot.data).toBe(false);
    expect(snapshot.data.accounts).toHaveLength(1);
    expect(snapshot.data.custom_currencies).toHaveLength(1);
    expect(snapshot.data.synced_settings).toHaveLength(1);

    const expectedChecksum = await sha256Hex(canonicalizeBackupData(snapshot.data));
    expect(snapshot.checksum).toBe(expectedChecksum);

    const validated = validateBackupEnvelope(snapshot, {
      knownMigrationIds: MIGRATIONS.map((m) => m.id),
    });
    expect(validated.ok).toBe(true);
  });

  it('aborts before any SQLite write on checksum mismatch, >100 MB file, or unknown migration', async () => {
    const db = await openReadyDatabase();
    await db.tracker.write(saveKeys.backupRestore, [
      {
        sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('mainCurrency', 'CAD', 100)",
      },
    ]);
    const valid = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
    const validJson = JSON.stringify(valid);

    // 1. >100 MB cap
    const tooLarge = await restoreBackupSnapshot(db, {
      rawText: validJson,
      byteLength: MAX_BACKUP_BYTES + 1,
    });
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) expect(tooLarge.error.message).toBe('file is larger than 100 MB');

    // 2. Checksum mismatch
    const badChecksum = await restoreBackupSnapshot(db, {
      rawText: JSON.stringify({ ...valid, checksum: '0'.repeat(64) }),
    });
    expect(badChecksum.ok).toBe(false);
    if (!badChecksum.ok) expect(badChecksum.error.message).toBe('file integrity check failed');

    // 3. Unknown migration
    const unknownMigration = await restoreBackupSnapshot(db, {
      rawText: JSON.stringify({ ...valid, migrations: [...valid.migrations, '9999-future'] }),
    });
    expect(unknownMigration.ok).toBe(false);
    if (!unknownMigration.ok) {
      expect(unknownMigration.error.message).toBe(
        'backup was created by a newer version of Exospine',
      );
    }

    // Existing DB state untouched
    const rows = await db.client.query<{ value: string }>(
      "SELECT value FROM synced_settings WHERE key = 'mainCurrency'",
    );
    expect(rows[0]?.value).toBe('CAD');
  });

  it('auto-skips Safety Backup at 0 entries and aborts Restore untouched on download failure', async () => {
    const db = await openReadyDatabase();
    // Create a valid backup with 1 entry to restore
    await db.tracker.write(saveKeys.backupRestore, [
      {
        sql: `INSERT INTO accounts (id, name, account_type, currency, sort_order, is_default, is_closed, created_at, updated_at)
              VALUES ('acc-1', 'Cash', 'cash', 'USD', 0, 1, 0, 100, 100)`,
      },
      {
        sql: `INSERT INTO entries (id, account_id, kind, direction, status, amount, currency, occurred_on, created_at, updated_at)
              VALUES ('ent-1', 'acc-1', 'standard', 'outflow', 'posted', 500, 'USD', '2026-01-01', 100, 100)`,
      },
    ]);
    const backupWithEntry = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
    const backupJson = JSON.stringify(backupWithEntry);

    // Clear entries so current ledger has 0 entries
    await db.tracker.write(saveKeys.backupRestore, [{ sql: 'DELETE FROM entries' }]);

    let downloadCalls = 0;
    const skippedResult = await restoreBackupSnapshot(db, {
      rawText: backupJson,
      safetyBackup: true,
      downloadSafetyBackup: () => {
        downloadCalls += 1;
      },
    });
    expect(skippedResult.ok).toBe(true);
    if (skippedResult.ok) expect(skippedResult.value.safetyBackupDownloaded).toBe(false);
    expect(downloadCalls).toBe(0);

    // Now ledger has 1 entry ('ent-1'); failing safety backup download aborts restore untouched
    const emptyBackup = await (async () => {
      const tempDb = await openReadyDatabase();
      return JSON.stringify(await buildBackupSnapshot(tempDb.client));
    })();

    const failedResult = await restoreBackupSnapshot(db, {
      rawText: emptyBackup,
      safetyBackup: true,
      downloadSafetyBackup: () => {
        throw new Error('disk full');
      },
    });
    expect(failedResult.ok).toBe(false);
    if (!failedResult.ok) {
      expect(failedResult.error.code).toBe('safety-backup-failed');
    }
    const entriesAfterFail = await db.client.query<{ id: string }>('SELECT id FROM entries');
    expect(entriesAfterFail).toHaveLength(1);

    // Succeeding safety backup download produces exospine-safety-backup-YYYY-MM-DD.json
    let capturedFilename = '';
    const okResult = await restoreBackupSnapshot(db, {
      rawText: emptyBackup,
      safetyBackup: true,
      downloadSafetyBackup: (filename) => {
        capturedFilename = filename;
      },
    });
    expect(okResult.ok).toBe(true);
    if (okResult.ok) expect(okResult.value.safetyBackupDownloaded).toBe(true);
    expect(capturedFilename).toMatch(/^exospine-safety-backup-\d{4}-\d{2}-\d{2}\.json$/);
  });

  it('rolls back atomically on broken reference or SQLite constraint / FK check failure', async () => {
    const db = await openReadyDatabase();
    await db.tracker.write(saveKeys.backupRestore, [
      {
        sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('mainCurrency', 'USD', 100)",
      },
    ]);

    const snapshot = await buildBackupSnapshot(db.client);
    // Inject an entry referencing a missing account
    const badRefData = {
      ...snapshot.data,
      entries: [
        {
          id: 'ent-bad',
          account_id: 'missing-acc',
          category_id: null,
          subcategory_id: null,
          kind: 'standard',
          direction: 'outflow',
          status: 'posted',
          amount: 100,
          currency: 'USD',
          occurred_on: '2026-01-01',
          time_of_day: null,
          title: '',
          note: '',
          book_id: null,
          tax_rate_id: null,
          tax_label: null,
          tax_rate: null,
          tax_amount: null,
          tax_is_manual: 0,
          equivalent_amount: null,
          equivalent_currency: null,
          transfer_group: null,
          loan_id: null,
          goal_id: null,
          manual_budget_id: null,
          excluded_budget_ids: '[]',
          schedule_kind: null,
          due_on: null,
          repeat_every: null,
          repeat_unit: null,
          repeat_end_on: null,
          next_occurrence_created: 0,
          series_id: null,
          series_on: null,
          series_day: null,
          created_at: 100,
          updated_at: 100,
        },
      ],
    };
    const badRefChecksum = await sha256Hex(canonicalizeBackupData(badRefData));
    const badRefResult = await restoreBackupSnapshot(db, {
      rawText: JSON.stringify({ ...snapshot, checksum: badRefChecksum, data: badRefData }),
    });
    expect(badRefResult.ok).toBe(false);
    if (!badRefResult.ok) expect(badRefResult.error.code).toBe('broken-reference');

    // Also verify SQLite transaction rollback when PRAGMA foreign_key_check finds a violation
    await db.tracker.write(saveKeys.backupRestore, [
      { sql: 'PRAGMA foreign_keys = ON' },
      { sql: 'CREATE TABLE fk_parent (id TEXT PRIMARY KEY)' },
      {
        sql: 'CREATE TABLE fk_child (id TEXT PRIMARY KEY, parent_id TEXT REFERENCES fk_parent(id))',
      },
      { sql: 'PRAGMA foreign_keys = OFF' },
      { sql: "INSERT INTO fk_child (id, parent_id) VALUES ('c1', 'missing-parent')" },
      { sql: 'PRAGMA foreign_keys = ON' },
    ]);
    const validEmpty = await buildBackupSnapshot(db.client);
    const fkFail = await restoreBackupSnapshot(db, {
      rawText: JSON.stringify({
        ...validEmpty,
        data: {
          ...validEmpty.data,
          synced_settings: [{ key: 'mainCurrency', value: 'EUR', updated_at: 200 }],
        },
        checksum: await sha256Hex(
          canonicalizeBackupData({
            ...validEmpty.data,
            synced_settings: [{ key: 'mainCurrency', value: 'EUR', updated_at: 200 }],
          }),
        ),
      }),
    });
    expect(fkFail.ok).toBe(false);
    // Original mainCurrency 'USD' must be intact (atomic rollback)
    const rows = await db.client.query<{ value: string }>(
      "SELECT value FROM synced_settings WHERE key = 'mainCurrency'",
    );
    expect(rows[0]?.value).toBe('USD');
  });

  it('preserves device_preferences, valid firstDayOfWeek (-1..6), and applies primaryAccountId fallback', async () => {
    const db = await openReadyDatabase();
    await db.tracker.write(saveKeys.backupRestore, [
      { sql: "INSERT INTO device_preferences (key, value) VALUES ('onboardingDone', 'true')" },
      {
        sql: "INSERT INTO device_preferences (key, value) VALUES ('primaryAccountId', 'old-closed')",
      },
    ]);

    const base = await buildBackupSnapshot(db.client);
    const data = {
      ...base.data,
      accounts: [
        {
          id: 'default-acc',
          name: 'Cash',
          account_type: 'cash',
          last4: null,
          currency: 'USD',
          default_book_id: null,
          colour: null,
          sort_order: 0,
          is_default: 1,
          is_closed: 0,
          created_at: 100,
          updated_at: 100,
        },
        {
          id: 'old-closed',
          name: 'Old Card',
          account_type: 'card',
          last4: null,
          currency: 'USD',
          default_book_id: null,
          colour: null,
          sort_order: 1,
          is_default: 0,
          is_closed: 1,
          created_at: 100,
          updated_at: 100,
        },
      ],
      synced_settings: [{ key: 'firstDayOfWeek', value: '5', updated_at: 200 }],
    };
    const checksum = await sha256Hex(canonicalizeBackupData(data));

    const result = await restoreBackupSnapshot(db, {
      rawText: JSON.stringify({ ...base, checksum, data }),
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.primaryAccountId).toBe('default-acc');

    const prefs = await db.client.query<{ key: string; value: string }>(
      'SELECT key, value FROM device_preferences ORDER BY key ASC',
    );
    expect(prefs).toEqual([
      { key: 'onboardingDone', value: 'true' },
      { key: 'primaryAccountId', value: 'default-acc' },
    ]);

    const settings = await db.client.query<{ value: string }>(
      "SELECT value FROM synced_settings WHERE key = 'firstDayOfWeek'",
    );
    expect(settings[0]?.value).toBe('5');
  });

  it('verifies checksum against raw data when an older v1 snapshot omits a newer table or has unknown row fields', async () => {
    const db = await openReadyDatabase();
    await db.tracker.write(saveKeys.backupRestore, [
      {
        sql: `INSERT INTO custom_currencies (id, code, name, symbol, exponent, created_at, updated_at)
              VALUES ('cc-stale', 'XAG', 'Silver', 'Ag', 2, 100, 100)`,
      },
    ]);

    const base = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
    const legacyData: Record<string, unknown> = {
      ...base.data,
      books: [
        {
          id: 'book-1',
          name: 'Home',
          kind: 'personal',
          extraField: 'ignored',
          sort_order: 0,
          is_default: 1,
          is_archived: 0,
          created_at: 100,
          updated_at: 100,
        },
      ],
    };
    delete legacyData.custom_currencies;
    const checksum = await sha256Hex(canonicalizeBackupData(legacyData));

    const result = await restoreBackupSnapshot(db, {
      rawText: JSON.stringify({ ...base, checksum, data: legacyData }),
    });
    expect(result.ok).toBe(true);

    const remainingCurrencies = await db.client.query<{ id: string }>(
      'SELECT id FROM custom_currencies',
    );
    expect(remainingCurrencies).toEqual([]);
  });

  it('exports and restores Budgets with their Category Limits', async () => {
    const db = await openReadyDatabase();
    const seed = [
      budgetStatement(testBudget({ name: 'Groceries' })),
      {
        sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
              VALUES ('budget-1', 'c1', NULL, 25, 100), ('budget-1', 'c2', 5000, NULL, 100)`,
      },
    ];
    await db.tracker.write(saveKeys.backupRestore, seed);
    const snapshot = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
    expect(snapshot.data.budgets.map((row) => row.name)).toEqual(['Groceries']);
    expect(snapshot.data.budget_category_limits).toHaveLength(2);

    await db.tracker.write(saveKeys.backupRestore, [
      { sql: 'DELETE FROM budget_category_limits' },
      { sql: 'DELETE FROM budgets' },
      budgetStatement(testBudget({ id: 'stale' as never, name: 'Stale' })),
    ]);
    const result = await restoreBackupSnapshot(db, { rawText: JSON.stringify(snapshot) });
    expect(result.ok).toBe(true);

    const budgets = await db.client.query<{ id: string; name: string }>(
      'SELECT id, name FROM budgets',
    );
    expect(budgets).toEqual([{ id: 'budget-1', name: 'Groceries' }]);
    const limits = await db.client.query<{
      category_id: string;
      limit_amount: number | null;
      limit_share: number | null;
    }>(
      'SELECT category_id, limit_amount, limit_share FROM budget_category_limits ORDER BY category_id',
    );
    expect(limits).toEqual([
      { category_id: 'c1', limit_amount: null, limit_share: 25 },
      { category_id: 'c2', limit_amount: 5000, limit_share: null },
    ]);
  });

  it('restores an older v1 backup without the Budget tables with no Budgets', async () => {
    const db = await openReadyDatabase();
    await db.tracker.write(saveKeys.backupRestore, [
      budgetStatement(testBudget()),
      {
        sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
              VALUES ('budget-1', 'c1', 100, NULL, 100)`,
      },
    ]);
    const base = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
    const oldData: Record<string, unknown> = { ...base.data };
    delete oldData.budgets;
    delete oldData.budget_category_limits;
    const checksum = await sha256Hex(canonicalizeBackupData(oldData));

    const result = await restoreBackupSnapshot(db, {
      rawText: JSON.stringify({ ...base, checksum, data: oldData }),
    });
    expect(result.ok).toBe(true);
    expect(await db.client.query('SELECT 1 FROM budgets')).toEqual([]);
    expect(await db.client.query('SELECT 1 FROM budget_category_limits')).toEqual([]);
  });

  describe('Saved Reports', () => {
    const reportState = (search: string): CustomReportState => ({
      version: CUSTOM_REPORT_STATE_VERSION,
      filter: { ...EMPTY_REPORT_FILTER, search },
      view: DEFAULT_VIEW_SETTINGS,
    });
    const saved = (id: string, name: string, search: string): SavedReport => ({
      id: id as SavedReportId,
      name,
      state: reportState(search),
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    });
    const listRows = (db: Awaited<ReturnType<typeof openReadyDatabase>>) =>
      db.client.query<{ id: string; name: string; filter: string; sort_order: number }>(
        'SELECT id, name, filter, sort_order FROM saved_reports ORDER BY id',
      );

    async function sealed(db: Awaited<ReturnType<typeof openReadyDatabase>>, edit: BackupData) {
      const base = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
      return JSON.stringify({ ...base, data: edit, checksum: await computeBackupChecksum(edit) });
    }

    it('round-trips two Saved Reports with names, states and order unchanged', async () => {
      const db = await openReadyDatabase();
      await db.tracker.write(saveKeys.backupRestore, [
        ...createSavedReportStatements(saved('r1', 'First', 'milk'), utcMillis(10)),
        ...createSavedReportStatements(saved('r2', 'Second', 'rent'), utcMillis(11)),
      ]);
      const before = await listRows(db);
      expect(before.map((row) => [row.id, row.sort_order])).toEqual([
        ['r1', 1],
        ['r2', 0],
      ]);
      const snapshot = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
      expect(snapshot.data.saved_reports.map((row) => row.name).sort()).toEqual([
        'First',
        'Second',
      ]);

      await db.tracker.write(saveKeys.backupRestore, [{ sql: 'DELETE FROM saved_reports' }]);
      expect((await restoreBackupSnapshot(db, { rawText: JSON.stringify(snapshot) })).ok).toBe(
        true,
      );
      expect(await listRows(db)).toEqual(before);
    });

    it('replaces the Saved Reports a Device holds with the Backup ones', async () => {
      const db = await openReadyDatabase();
      const snapshot = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
      await db.tracker.write(saveKeys.backupRestore, [
        ...createSavedReportStatements(saved('stale', 'Stale', ''), utcMillis(10)),
      ]);
      expect((await restoreBackupSnapshot(db, { rawText: JSON.stringify(snapshot) })).ok).toBe(
        true,
      );
      expect(await listRows(db)).toEqual([]);
    });

    it('restores the 0.1.0 fixture, which has no saved_reports key, with none and no error', async () => {
      const rawText = readFileSync(
        join(__dirname, 'fixtures', 'format-1', '0.1.0', 'backup.json'),
        'utf8',
      );
      expect(rawText).not.toContain('saved_reports');
      const db = await openReadyDatabase();
      await db.tracker.write(
        saveKeys.backupRestore,
        createSavedReportStatements(saved('stale', 'Stale', ''), utcMillis(10)),
      );
      expect((await restoreBackupSnapshot(db, { rawText })).ok).toBe(true);
      expect(await listRows(db)).toEqual([]);
    });

    it('keeps two equal names and 201 rows from a Backup', async () => {
      const db = await openReadyDatabase();
      const snapshot = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
      const text = customReportStateJson(reportState(''));
      const row = (id: string, name: string, order: number) => ({
        id,
        name,
        filter: text,
        sort_order: order,
        created_at: 1,
        updated_at: 1,
      });
      const twins = { ...snapshot.data, saved_reports: [row('a', 'Same', 0), row('b', 'Same', 1)] };
      expect((await restoreBackupSnapshot(db, { rawText: await sealed(db, twins) })).ok).toBe(true);
      expect((await listRows(db)).map((r) => r.name)).toEqual(['Same', 'Same']);

      const many = {
        ...snapshot.data,
        saved_reports: Array.from({ length: 201 }, (_, i) =>
          row(`r${String(i)}`, `N${String(i)}`, i),
        ),
      };
      expect((await restoreBackupSnapshot(db, { rawText: await sealed(db, many) })).ok).toBe(true);
      expect(await listRows(db)).toHaveLength(201);
    });

    it('refuses a blank name or an unreadable filter with one row message, nothing half restored', async () => {
      const db = await openReadyDatabase();
      await db.tracker.write(
        saveKeys.backupRestore,
        createSavedReportStatements(saved('keep', 'Keep', ''), utcMillis(10)),
      );
      const snapshot = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
      const good = {
        id: 'x',
        name: 'Good',
        filter: customReportStateJson(reportState('')),
        sort_order: 0,
        created_at: 1,
        updated_at: 1,
      };
      for (const bad of [{ name: '' }, { filter: '{"version":99}' }, { filter: 'nope' }]) {
        const data = { ...snapshot.data, saved_reports: [good, { ...good, id: 'y', ...bad }] };
        const result = await restoreBackupSnapshot(db, { rawText: await sealed(db, data) });
        expect(result).toEqual({
          ok: false,
          error: { code: 'invalid-row', message: 'Invalid row in "saved_reports"' },
        });
        expect((await listRows(db)).map((r) => r.id)).toEqual(['keep']);
      }
    });
  });

  it('reports a restore that cannot save as failed, and keeps nothing of it', async () => {
    const db = await openReadyDatabase();
    await db.tracker.write(saveKeys.preference('seed'), [
      {
        sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('mainCurrency', 'USD', 100)",
      },
    ]);
    const snapshot = await buildBackupSnapshot(db.client);

    await db.tracker.write(saveKeys.preference('trigger'), [
      {
        sql: "CREATE TRIGGER no_settings BEFORE INSERT ON synced_settings BEGIN SELECT RAISE(ABORT, 'disk full'); END",
      },
    ]);

    const result = await restoreBackupSnapshot(db, { rawText: JSON.stringify(snapshot) });
    expect(result).toEqual({
      ok: false,
      error: { code: 'storage', message: RESTORE_FAILED_TEXT },
    });
    expect(db.tracker.getState().unsavedCount).toBe(0);
    expect(await db.client.query('SELECT value FROM synced_settings')).toEqual([{ value: 'USD' }]);
  });

  it('reports a refused restore when another tab took over', async () => {
    const db = await openReadyDatabase();
    const snapshot = await buildBackupSnapshot(db.client);
    db.tracker.stop();

    const result = await restoreBackupSnapshot(db, { rawText: JSON.stringify(snapshot) });
    expect(result).toEqual({
      ok: false,
      error: { code: 'storage', message: 'Not saved: Exospine is now open in another tab.' },
    });
  });
});

describe('a Device that holds Tax Filings and no Entry', () => {
  it.each([
    { filing: 'a filing', id: 'q3', listed: 1 },
    { filing: 'a filing the list cannot read', id: ' q3', listed: 0 },
  ])(
    'takes the Safety Backup for $filing, and a failed one stops the restore',
    async ({ id, listed }) => {
      const db = await openReadyDatabase();
      const rawText = JSON.stringify(await buildBackupSnapshot(db.client));
      await db.tracker.write(saveKeys.backupRestore, [taxFilingStatement(testTaxFiling(id))]);
      expect(await listTaxFilings(db.client)).toHaveLength(listed);
      const filings = () => db.client.query<{ id: string }>('SELECT id FROM tax_filings');
      const restore = (downloadSafetyBackup: (filename: string, content: string) => void) =>
        restoreBackupSnapshot(db, { rawText, safetyBackup: true, downloadSafetyBackup });

      const failed = await restore(() => {
        throw new Error('disk full');
      });
      expect(failed).toEqual({
        ok: false,
        error: { code: 'safety-backup-failed', message: RESTORE_SAFETY_BACKUP_TEXT },
      });
      expect(await filings()).toEqual([{ id }]);

      const downloads: string[] = [];
      const restored = await restore((_filename, content) => {
        downloads.push(content);
      });
      expect(restored).toMatchObject({ ok: true, value: { safetyBackupDownloaded: true } });
      expect(downloads).toHaveLength(1);
      expect(downloads[0]).toContain(`"id":"${id}"`);
      expect(await filings()).toEqual([]);
    },
  );
});
