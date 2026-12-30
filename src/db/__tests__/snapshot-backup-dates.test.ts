/// <reference types="node" />
// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type BackupTableName, parseCivilDate } from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildBackupSnapshot, computeBackupChecksum } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { type Database, startDatabase } from '../startup/start-database';
import { createMemoryClient, fixedOwnership } from '../testing';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

const ROOT = join(__dirname, 'fixtures', 'format-1');
const SAMPLE = '0.1.24';

type DateColumn = readonly [table: BackupTableName, field: string];

const REQUIRED_DATES: readonly DateColumn[] = [
  ['entries', 'occurred_on'],
  ['budgets', 'start_date'],
];
const NULLABLE_DATES: readonly DateColumn[] = [
  ['entries', 'due_on'],
  ['entries', 'repeat_end_on'],
  ['entries', 'series_on'],
  ['recently_deleted', 'entry_date'],
  ['budgets', 'end_date'],
  ['goals', 'target_date'],
  ['loans', 'first_due_date'],
  ['loans', 'target_date'],
];
const DATES = [...REQUIRED_DATES, ...NULLABLE_DATES];

type Row = Record<string, unknown>;
interface BackupFile {
  data: Record<string, Row[]>;
  checksum: string;
}

async function emptyDatabase(): Promise<Database> {
  const started = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: () => createMemoryClient(),
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (started.kind !== 'ready') throw new Error('database did not start');
  return started.database;
}

const sampleText = (version: string) => readFileSync(join(ROOT, version, 'backup.json'), 'utf8');
const readSample = (version: string) => JSON.parse(sampleText(version)) as BackupFile;

/** The sample with the first row of `table` changed by hand, and its checksum made right again. */
async function changedSample(table: BackupTableName, change: (row: Row) => Row): Promise<string> {
  const file = readSample(SAMPLE);
  const [first, ...rest] = file.data[table] ?? [];
  if (first === undefined) throw new Error(`no ${table} row in the sample`);
  file.data[table] = [change(first), ...rest];
  file.checksum = await computeBackupChecksum(file.data);
  return JSON.stringify(file);
}

const withField = (table: BackupTableName, field: string, value: unknown) =>
  changedSample(table, (row) => ({ ...row, [field]: value }));

const refusal = (table: BackupTableName) => ({
  ok: false,
  error: { code: 'invalid-row', message: `Invalid row in "${table}"` },
});

/** The restored value of `field` in the row that `changedSample` changed. */
async function restoredValue(rawText: string, [table, field]: DateColumn): Promise<unknown> {
  const database = await emptyDatabase();
  expect(await restoreBackupSnapshot(database, { rawText })).toMatchObject({ ok: true });
  const id = readSample(SAMPLE).data[table]?.[0]?.id;
  const { data } = await buildBackupSnapshot(database.client);
  const row = (data[table] as unknown as readonly Row[]).find((candidate) => candidate.id === id);
  if (row === undefined) throw new Error(`the ${table} row was not restored`);
  return row[field];
}

describe('a Backup date that does not exist', () => {
  it.each(DATES)('refuses %s.%s', async (table, field) => {
    const database = await emptyDatabase();
    for (const value of ['2027-02-30', '2027-02-29', '', 20270228]) {
      const rawText = await withField(table, field, value);
      const result = await restoreBackupSnapshot(database, { rawText });
      expect(result, JSON.stringify(value)).toEqual(refusal(table));
    }
  });

  it.each(DATES)('restores Feb 29 of a leap year in %s.%s', async (table, field) => {
    const rawText = await withField(table, field, '2028-02-29');
    expect(await restoredValue(rawText, [table, field])).toBe('2028-02-29');
  });

  it.each(NULLABLE_DATES)('restores null and a missing column in %s.%s', async (table, field) => {
    const withNull = await withField(table, field, null);
    expect(await restoredValue(withNull, [table, field])).toBeNull();
    const without = await changedSample(table, ({ [field]: _dropped, ...rest }) => rest);
    expect(await restoredValue(without, [table, field])).toBeNull();
  });

  it.each(REQUIRED_DATES)('refuses null and a missing column in %s.%s', async (table, field) => {
    const database = await emptyDatabase();
    const withNull = await withField(table, field, null);
    expect(await restoreBackupSnapshot(database, { rawText: withNull })).toEqual(refusal(table));
    const without = await changedSample(table, ({ [field]: _dropped, ...rest }) => rest);
    expect(await restoreBackupSnapshot(database, { rawText: without })).toEqual(refusal(table));
  });

  it('is in no committed sample', () => {
    const bad: string[] = [];
    let seen = 0;
    for (const version of readdirSync(ROOT)) {
      const { data } = readSample(version);
      for (const [table, field] of DATES) {
        for (const row of data[table] ?? []) {
          const value = row[field] ?? null;
          if (value === null) continue;
          seen += 1;
          if (typeof value !== 'string' || !parseCivilDate(value).ok) {
            bad.push(`${version} ${table}.${field}`);
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  });
});

describe('a Backup filing id with a space at an end', () => {
  it.each(['f1 ', ' f1', ' '])('refuses the id "%s"', async (id) => {
    const rawText = await withField('tax_filings', 'id', id);
    expect(await restoreBackupSnapshot(await emptyDatabase(), { rawText })).toEqual(
      refusal('tax_filings'),
    );
  });
});

describe('a refused restore', () => {
  it.each([
    ['entries', 'occurred_on', '2027-02-30'],
    ['loans', 'target_date', '2027-02-30'],
    ['tax_filings', 'id', 'f1 '],
  ] as const)(
    'leaves the Device as it was and takes no Safety Backup (%s.%s)',
    async (table, field, value) => {
      const database = await emptyDatabase();
      const { client } = database;
      const good = await restoreBackupSnapshot(database, { rawText: sampleText(SAMPLE) });
      expect(good.ok).toBe(true);
      const stored = async () => ({
        data: (await buildBackupSnapshot(client)).data,
        preferences: await client.query('SELECT * FROM device_preferences ORDER BY key'),
      });
      const before = await stored();
      expect(before.data[table].length).toBeGreaterThan(0);

      const downloads: string[] = [];
      const refused = await restoreBackupSnapshot(database, {
        rawText: await withField(table, field, value),
        safetyBackup: true,
        downloadSafetyBackup: (filename) => {
          downloads.push(filename);
        },
      });

      expect(refused).toEqual(refusal(table));
      expect(downloads).toEqual([]);
      expect(await stored()).toEqual(before);
    },
  );
});
