/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { AccountId } from '@/domain';
import { PACKAGE_VERSION } from '@/test/package-version';
import { seedSaved } from '@/test/seed-saved';
import { describe, expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { saveKeys } from '../save/save-keys';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { accountStatement, testAccount } from '../testing';
import { openReadyDatabase } from './snapshot-backup-restore-setup';

type Database = Awaited<ReturnType<typeof openReadyDatabase>>;

const OLD_BACKUP = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'format-1', '0.1.24', 'backup.json'), 'utf8'),
) as Record<string, unknown>;

const accountNames = (db: Database) =>
  db.client.query<{ name: string }>('SELECT name FROM accounts ORDER BY name');

const run = (db: Database, statement: Statement) =>
  seedSaved(db.tracker.write(saveKeys.backupRestore, [statement]));

const addAccount = (db: Database, id: string, name: string) =>
  run(db, accountStatement(testAccount({ id: id as AccountId, name })));

/** A Backup that holds the Account Cash, and a Device that since holds Wallet instead. */
async function backupAndChangedDevice() {
  const db = await openReadyDatabase();
  await addAccount(db, 'acc-1', 'Cash');
  const backup = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
  await run(db, { sql: 'DELETE FROM accounts' });
  await addAccount(db, 'acc-2', 'Wallet');
  return { db, backup };
}

describe('the version inside a Backup', () => {
  it('writes the full version from package.json', async () => {
    const db = await openReadyDatabase();
    const backup = await buildBackupSnapshot(db.client);

    expect(backup.appVersion).toBe(PACKAGE_VERSION);
  });

  it('has the same top-level fields as before, and no build code', async () => {
    const db = await openReadyDatabase();
    const backup = await buildBackupSnapshot(db.client);

    expect(Object.keys(backup).sort()).toEqual(Object.keys(OLD_BACKUP).sort());
  });

  it.each([
    ['an older version', '0.0.1'],
    ['a much newer version', '99.0.0'],
    ['a short version', '1.5'],
    ['a text that is no number', 'next'],
  ])('restores a Backup with %s', async (_case, appVersion) => {
    const { db, backup } = await backupAndChangedDevice();

    const result = await restoreBackupSnapshot(db, {
      rawText: JSON.stringify({ ...backup, appVersion }),
    });

    expect(result.ok).toBe(true);
    expect(await accountNames(db)).toEqual([{ name: 'Cash' }]);
  });

  // JSON.stringify leaves out an undefined field, so the last case has no appVersion at all.
  it.each([
    ['an empty version', ''],
    ['a number as its version', 1.5],
    ['no version', undefined],
  ])('refuses a Backup with %s and keeps the rows', async (_case, appVersion) => {
    const { db, backup } = await backupAndChangedDevice();

    const result = await restoreBackupSnapshot(db, {
      rawText: JSON.stringify({ ...backup, appVersion }),
    });

    expect(result.ok).toBe(false);
    expect(await accountNames(db)).toEqual([{ name: 'Wallet' }]);
  });
});
