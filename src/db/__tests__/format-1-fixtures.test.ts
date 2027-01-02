/// <reference types="node" />
// @vitest-environment node
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { BACKUP_FORMAT_VERSION, CUSTOM_REPORT_STATE_VERSION, SYNCED_BACKUP_TABLES } from '@/domain';
import { describe, expect, it } from 'vitest';

import { FORMAT_VERSION, migrate } from '../schema/migrate';
import { MIGRATIONS } from '../schema/migrations';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { type Database, startDatabase } from '../startup/start-database';
import { buildFormatSample, createMemoryClient, fixedOwnership } from '../testing';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import {
  hasSampleOfTodaysMigrations,
  missingFromSamples,
  type SampleFacts,
  samplesOfToday,
  type TodayFacts,
} from './format-sample-rule';

const ROOT = join(__dirname, 'fixtures', 'format-1');
const DATABASE_FILE = 'database.sqlite3';
const BACKUP_FILE = 'backup.json';
const TODAY: TodayFacts = {
  migrations: MIGRATIONS.map((migration) => migration.id),
  backupFormatVersion: BACKUP_FORMAT_VERSION,
  reportStateVersion: CUSTOM_REPORT_STATE_VERSION,
  databaseVersion: FORMAT_VERSION,
};

interface Row {
  readonly id?: unknown;
}
type Rows = Record<string, readonly Row[]>;

function folders(): string[] {
  if (!existsSync(ROOT)) return [];
  return readdirSync(ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

/** Every sample row is found by id and keeps the sample's fields; later formats may add columns. */
function expectRowsIntact(sample: Rows, actual: Rows): void {
  for (const table of Object.keys(sample)) {
    for (const row of sample[table] ?? []) {
      const found = (actual[table] ?? []).find((candidate) => candidate.id === row.id);
      expect(found, `${table} ${String(row.id)}`).toMatchObject(row);
    }
  }
}

interface SampleBackup {
  readonly formatVersion: number;
  readonly migrations: readonly string[];
  readonly data: Rows;
}

function sampleBackup(folder: string): SampleBackup {
  return JSON.parse(readFileSync(join(ROOT, folder, BACKUP_FILE), 'utf8')) as SampleBackup;
}

function sampleRows(folder: string): Rows {
  return sampleBackup(folder).data;
}

async function sampleFacts(folder: string): Promise<SampleFacts> {
  const backup = sampleBackup(folder);
  const reports = (backup.data.saved_reports ?? []) as readonly { readonly filter: string }[];
  const image = new Uint8Array(readFileSync(join(ROOT, folder, DATABASE_FILE)));
  const client = await createMemoryClient(image);
  try {
    // Read before anything migrates the database.
    const pragma = await client.query('PRAGMA user_version');
    return {
      folder,
      migrations: backup.migrations,
      backupFormatVersion: backup.formatVersion,
      reportVersions: reports.map(
        (report) => (JSON.parse(report.filter) as { version: number }).version,
      ),
      databaseVersion: Number(pragma[0]?.user_version),
    };
  } finally {
    await client.close();
  }
}

function readSamples(): Promise<SampleFacts[]> {
  return Promise.all(folders().map(sampleFacts));
}

/** A started, empty in-memory database to restore into. */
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

/**
 * Outside CI, writes a sample when none has today's migrations. An existing folder is never written
 * to. Top level, so the folders are listed after it.
 */
async function ensureSample(): Promise<SampleFacts[]> {
  const found = await readSamples();
  const folder = join(ROOT, `data-${String(TODAY.migrations.length)}`);
  if (process.env.CI !== undefined) return found;
  if (hasSampleOfTodaysMigrations(found, TODAY) || existsSync(folder)) return found;
  const sample = await buildFormatSample();
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, DATABASE_FILE), sample.database);
  writeFileSync(join(folder, BACKUP_FILE), sample.backup);
  return readSamples();
}

const samples = await ensureSample();

describe('stored format 1 fixtures', () => {
  it('has a sample of the data of today', () => {
    expect(missingFromSamples(samples, TODAY)).toEqual([]);
  });

  it('holds a row in every Backup table', () => {
    const current = samplesOfToday(samples, TODAY);
    expect(current.length).toBeGreaterThan(0);
    for (const { folder } of current) {
      const rows = sampleRows(folder);
      for (const table of SYNCED_BACKUP_TABLES) {
        expect(rows[table]?.length, `${folder} ${table}`).toBeGreaterThan(0);
      }
    }
  });

  it('restores a Backup made before Tax Filings existed with none and no error', async () => {
    expect(Object.keys(sampleRows('0.1.0'))).not.toContain('tax_filings');
    const database = await emptyDatabase();
    const rawText = readFileSync(join(ROOT, '0.1.0', BACKUP_FILE), 'utf8');
    expect(await restoreBackupSnapshot(database, { rawText })).toMatchObject({ ok: true });
    expect((await buildBackupSnapshot(database.client)).data.tax_filings).toEqual([]);
  });

  for (const { folder } of samples) {
    it(`opens the ${folder} sample database, migrating forward, with every row intact`, async () => {
      const image = new Uint8Array(readFileSync(join(ROOT, folder, DATABASE_FILE)));
      const client = await createMemoryClient(image);
      try {
        expect((await migrate(client)).ok).toBe(true);
        const now = (await buildBackupSnapshot(client)).data as unknown as Rows;
        expectRowsIntact(sampleRows(folder), now);
        const prefs = await client.query('SELECT key FROM device_preferences');
        expect(prefs.length).toBeGreaterThan(0);
      } finally {
        await client.close();
      }
    });

    it(`restores the ${folder} sample Backup with every row intact`, async () => {
      const database = await emptyDatabase();
      const rawText = readFileSync(join(ROOT, folder, BACKUP_FILE), 'utf8');
      const result = await restoreBackupSnapshot(database, { rawText });
      expect(result.ok).toBe(true);
      const now = (await buildBackupSnapshot(database.client)).data as unknown as Rows;
      expectRowsIntact(sampleRows(folder), now);
    });
  }
});
