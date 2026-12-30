// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { saveKeys } from '../save/save-keys';
import { clearThisDevice } from '../snapshot/clear-device';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

const UNSAVED = {
  ok: false,
  error: {
    code: 'unsaved-changes',
    message:
      'some changes are not saved yet. Try again once they are saved. To restore without them, clear this device in Settings first, then restore.',
  },
};
const OTHER_TAB = {
  ok: false,
  error: { code: 'storage', message: 'Not saved: Exospine is now open in another tab.' },
};

const account = (id: string) => ({
  sql: `INSERT INTO accounts (id, name, account_type, currency, sort_order, is_default, is_closed, created_at, updated_at)
    VALUES ('${id}', '${id}', 'cash', 'USD', 0, 0, 0, 100, 100)`,
});

/** A database that turns down, or holds, every write naming 'stuck'. The file holds 'file-row'. */
async function setup() {
  const control: { refusing: boolean; held: Promise<void> | null } = {
    refusing: false,
    held: null,
  };
  const sent: string[] = [];
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: async () => {
      const real = await createMemoryClient();
      return {
        ...real,
        transaction: async (statements) => {
          const sql = statements.map((s) => s.sql).join(' ');
          sent.push(sql);
          if (sql.includes("'stuck'")) {
            await control.held;
            if (control.refusing) throw new Error('disk full');
          }
          return real.transaction(statements);
        },
      };
    },
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  const db = result.database;
  await db.tracker.write(saveKeys.preference('seed'), [account('file-row')]);
  const rawText = JSON.stringify(await buildBackupSnapshot(db.client));
  const downloads: string[] = [];
  const restore = () =>
    restoreBackupSnapshot(db, {
      rawText,
      safetyBackup: true,
      downloadSafetyBackup: (_name, content) => {
        downloads.push(content);
      },
    });
  // A Tax Filing makes the Device hold data, so a Safety Backup is due.
  await db.tracker.write(saveKeys.preference('filing'), [
    account('here'),
    taxFilingStatement(testTaxFiling('q3')),
  ]);
  const wait = () => db.tracker.write(saveKeys.preference('stuck'), [account('stuck')]);
  const ids = async () =>
    (await db.client.query<{ id: string }>('SELECT id FROM accounts ORDER BY id')).map((r) => r.id);
  return { db, control, sent, downloads, restore, wait, ids };
}

describe('a Restore with unsaved changes (#688)', () => {
  it('a change that cannot be saved holds the Restore back; after a clear the Restore runs', async () => {
    const { db, control, sent, downloads, restore, wait, ids } = await setup();
    control.refusing = true;
    await wait();
    const before = sent.length;

    expect(await restore()).toEqual(UNSAVED);
    // Only the waiting change was tried again.
    expect(sent.slice(before)).toHaveLength(1);
    expect(downloads).toEqual([]);
    expect(await ids()).toEqual(['file-row', 'here']);

    await clearThisDevice(db.tracker);
    vi.useFakeTimers();
    expect((await restore()).ok).toBe(true);
    await vi.advanceTimersByTimeAsync(30_000);
    vi.useRealTimers();
    expect(await ids()).toEqual(['file-row']);
    expect(await db.client.query('SELECT id FROM books')).toHaveLength(1);
    expect(db.tracker.getState().unsavedCount).toBe(0);
  });

  it('saves the waiting change first once storage recovers, and the Safety Backup holds it', async () => {
    const { control, downloads, restore, wait, ids } = await setup();
    control.refusing = true;
    await wait();
    control.refusing = false;

    await expect(restore()).resolves.toMatchObject({ ok: true });
    expect(await ids()).toEqual(['file-row']);
    expect(downloads[0]).toContain('"id":"stuck"');
  });

  it('reads as another tab, with no download, when this tab is stopped during the flush', async () => {
    const { db, control, downloads, restore, wait } = await setup();
    control.refusing = true;
    await wait();
    let release: () => void = () => undefined;
    control.held = new Promise<void>((resolve) => (release = resolve));
    const press = restore();
    await new Promise((resolve) => setTimeout(resolve, 20));
    db.tracker.stop();
    release();

    expect(await press).toEqual(OTHER_TAB);
    expect(downloads).toEqual([]);
  });
});
