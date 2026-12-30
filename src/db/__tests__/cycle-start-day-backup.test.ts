// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { utcMillis, validateBackupEnvelope } from '@/domain';
import { describe, expect, it } from 'vitest';

import { getCycleStartDay, setCycleStartDayStatement } from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

async function openReadyDatabase() {
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: createMemoryClient,
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  return result.database;
}

describe('Cycle start day in a Backup', () => {
  it('a Backup holding day 25 validates and restores 25 on another Device', async () => {
    const source = await openReadyDatabase();
    await source.tracker.write(saveKeys.cycleStartDay, [
      setCycleStartDayStatement(25, utcMillis(100)),
    ]);
    const snapshot = await buildBackupSnapshot(source.client, { exportedAt: 1_700_000_000_000 });
    expect(snapshot.data.synced_settings).toContainEqual(
      expect.objectContaining({ key: 'cycleStartDay', value: '25' }),
    );
    const rawText = JSON.stringify(snapshot);
    expect(validateBackupEnvelope(JSON.parse(rawText)).ok).toBe(true);

    const other = await openReadyDatabase();
    expect(await getCycleStartDay(other.client)).toBe(1);
    expect((await restoreBackupSnapshot(other, { rawText })).ok).toBe(true);
    expect(await getCycleStartDay(other.client)).toBe(25);
  });

  it('the 0.1 fixture, which has no start day, restores and reads day 1', async () => {
    const rawText = readFileSync(
      join(__dirname, 'fixtures', 'format-1', '0.1.0', 'backup.json'),
      'utf8',
    );
    expect(rawText).not.toContain('cycleStartDay');
    const db = await openReadyDatabase();
    await db.tracker.write(saveKeys.cycleStartDay, [setCycleStartDayStatement(25, utcMillis(100))]);
    expect((await restoreBackupSnapshot(db, { rawText })).ok).toBe(true);
    expect(await getCycleStartDay(db.client)).toBe(1);
  });
});
