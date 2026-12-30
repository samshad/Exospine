// @vitest-environment node
import {
  SYNCED_BACKUP_TABLES,
  type AccountId,
  type CurrencyCode,
  type EntryId,
  type UtcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient, ReadClient, SqlValue } from '../client/db-client';
import {
  countWaiting,
  deleteSyncStateStatement,
  forgetUploaded,
  getSyncState,
  readSeq,
  readUploadCopy,
  setSyncStateStatement,
} from '../repositories/sync-state-repository';
import { createSaveTracker } from '../save/save-tracker';
import { migrate } from '../schema/migrate';
import { clearThisDevice } from '../snapshot/clear-device';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { entrySeed, firstRunSeed, testEntry, testTransfer } from '../testing';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';

interface SyncChangeRow extends Record<string, SqlValue> {
  table_name: string;
  item_key: string;
  seq: number;
  auto: number;
}

let client: DbClient;

afterEach(async () => {
  await client.close();
});

const openMigrated = async () => {
  client = await createMemoryClient();
  expect((await migrate(client)).ok).toBe(true);
  return client;
};

const readChanges = (c: DbClient) =>
  c.query<SyncChangeRow>(
    'SELECT table_name, item_key, seq, auto FROM sync_changes ORDER BY table_name, item_key',
  );

describe('sync-state-repository, Transfer grouping, Clear, and local-only tables', () => {
  it('groups Transfer halves under transfer_group so a Transfer counts once', async () => {
    const db = await openMigrated();
    await db.transaction([
      ...firstRunSeed('CAD' as CurrencyCode),
      setSyncStateStatement('recording', '1'),
    ]);
    const [outHalf, inHalf] = testTransfer('tg-1', 'default' as AccountId, 'acc-2' as AccountId);
    await db.transaction(entrySeed([outHalf, inHalf]));

    expect((await readChanges(db)).filter((c) => c.table_name === 'entries')).toEqual([
      expect.objectContaining({ table_name: 'entries', item_key: 'tg-1', auto: 0 }),
    ]);
    expect(await countWaiting(db)).toBe(1);
  });

  it('Clear This Device empties sync_state before synced tables so triggers record nothing', async () => {
    const db = await openMigrated();
    const tracker = createSaveTracker({ client: db, storage: createMemoryStorage() });
    await db.transaction([
      ...firstRunSeed('CAD' as CurrencyCode),
      setSyncStateStatement('recording', '1'),
      ...entrySeed([testEntry({ id: 'e-1' as EntryId })]),
    ]);
    expect(await countWaiting(db)).toBeGreaterThan(0);

    await clearThisDevice(tracker);

    expect(await getSyncState(db, 'recording')).toBeNull();
    expect(await readSeq(db)).toBe(0);
    expect(await readChanges(db)).toEqual([]);
  });

  it('keeps sync_state and sync_changes local (not in synced backup tables or snapshot)', async () => {
    const db = await openMigrated();
    expect(SYNCED_BACKUP_TABLES).not.toContain('sync_state');
    expect(SYNCED_BACKUP_TABLES).not.toContain('sync_changes');
    await db.transaction([
      ...firstRunSeed('CAD' as CurrencyCode),
      setSyncStateStatement('epoch', '3'),
    ]);
    const snap = await buildBackupSnapshot(db);
    expect(Object.keys(snap.data)).not.toContain('sync_state');
    expect(Object.keys(snap.data)).not.toContain('sync_changes');
    expect(snap.migrations).toContain('0520-sync-state');
  });

  it('reads seq first in readUploadCopy, supports get/set/delete state, and forgetUploaded(seq)', async () => {
    const db = await openMigrated();
    await db.transaction([
      ...firstRunSeed('CAD' as CurrencyCode),
      setSyncStateStatement('recording', '1'),
      setSyncStateStatement('epoch', '2'),
    ]);
    expect(await getSyncState(db, 'epoch')).toBe('2');
    await db.transaction([deleteSyncStateStatement('epoch')]);
    expect(await getSyncState(db, 'epoch')).toBeNull();

    await db.transaction(
      entrySeed([testEntry({ id: 'e-a' as EntryId, updatedAt: 100 as UtcMillis })]),
    );
    const seenSql: string[] = [];
    const spy: ReadClient = {
      query: (q, params) => {
        seenSql.push(q);
        return db.query(q, params);
      },
    };
    const copy = await readUploadCopy(spy);
    expect(seenSql[0]).toMatch(/sync_state/);
    expect(copy.seq).toBeGreaterThan(0);
    expect(copy.snapshot.data.entries.some((e) => e.id === 'e-a')).toBe(true);

    await db.transaction(
      entrySeed([testEntry({ id: 'e-b' as EntryId, updatedAt: 200 as UtcMillis })]),
    );
    await db.transaction([forgetUploaded(copy.seq)]);

    expect((await readChanges(db)).map((r) => r.item_key)).toEqual(['e-b']);
    expect(await countWaiting(db)).toBe(1);
  });
});
