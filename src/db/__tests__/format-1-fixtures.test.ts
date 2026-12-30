/// <reference types="node" />
// @vitest-environment node
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { SYNCED_BACKUP_TABLES } from '@/domain';
import { APP_VERSION } from '@/shared/lib/app-version';
import { describe, expect, it } from 'vitest';

import { migrate } from '../schema/migrate';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { type Database, startDatabase } from '../startup/start-database';
import { buildFormatSample, createMemoryClient, fixedOwnership } from '../testing';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

const ROOT = join(__dirname, 'fixtures', 'format-1');
const DATABASE_FILE = 'database.sqlite3';
const BACKUP_FILE = 'backup.json';

interface Row {
  readonly id?: unknown;
}
type Rows = Record<string, readonly Row[]>;

function versions(): string[] {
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

function sampleRows(version: string): Rows {
  const backup = JSON.parse(readFileSync(join(ROOT, version, BACKUP_FILE), 'utf8')) as {
    data: Rows;
  };
  return backup.data;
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

/** Writes this build's sample when its folder is missing (never when it exists, so reruns change nothing). Top level, so the folders are listed after it. */
async function ensureSample(): Promise<void> {
  const folder = join(ROOT, APP_VERSION);
  if (existsSync(folder)) return;
  if (process.env.CI !== undefined) {
    throw new Error(`Commit the format-1 sample for ${APP_VERSION}`);
  }
  const sample = await buildFormatSample();
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, DATABASE_FILE), sample.database);
  writeFileSync(join(folder, BACKUP_FILE), sample.backup);
}

await ensureSample();

describe('stored format 1 fixtures', () => {
  it('holds a row in every Backup table', () => {
    const rows = sampleRows(APP_VERSION);
    for (const table of SYNCED_BACKUP_TABLES) {
      expect(rows[table]?.length, table).toBeGreaterThan(0);
    }
  });

  it('restores a Backup made before Tax Filings existed with none and no error', async () => {
    expect(Object.keys(sampleRows('0.1.0'))).not.toContain('tax_filings');
    const database = await emptyDatabase();
    const rawText = readFileSync(join(ROOT, '0.1.0', BACKUP_FILE), 'utf8');
    expect(await restoreBackupSnapshot(database, { rawText })).toMatchObject({ ok: true });
    expect((await buildBackupSnapshot(database.client)).data.tax_filings).toEqual([]);
  });

  for (const version of versions()) {
    it(`opens the ${version} sample database, migrating forward, with every row intact`, async () => {
      const image = new Uint8Array(readFileSync(join(ROOT, version, DATABASE_FILE)));
      const client = await createMemoryClient(image);
      try {
        expect((await migrate(client)).ok).toBe(true);
        const now = (await buildBackupSnapshot(client)).data as unknown as Rows;
        expectRowsIntact(sampleRows(version), now);
        const prefs = await client.query('SELECT key FROM device_preferences');
        expect(prefs.length).toBeGreaterThan(0);
      } finally {
        await client.close();
      }
    });

    it(`restores the ${version} sample Backup with every row intact`, async () => {
      const database = await emptyDatabase();
      const rawText = readFileSync(join(ROOT, version, BACKUP_FILE), 'utf8');
      const result = await restoreBackupSnapshot(database, { rawText });
      expect(result.ok).toBe(true);
      const now = (await buildBackupSnapshot(database.client)).data as unknown as Rows;
      expectRowsIntact(sampleRows(version), now);
    });
  }
});
