// @vitest-environment node
import type { CurrencyCode, EntryId } from '@/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Statement } from '../client/db-client';
import { createEntryStatement } from '../repositories/entries-repository';
import { saveKeys } from '../save/save-keys';
import { RETRY_MS } from '../save/save-tracker';
import { clearThisDevice } from '../snapshot/clear-device';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { startDatabase } from '../startup/start-database';
import { testEntry } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { firstRunSeed } from '../testing/seeds';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

const replacesAll = (statements: readonly Statement[]) =>
  statements.some(({ sql }) => sql === 'DELETE FROM entries');

/** `large`: a full disk that still takes one Entry. `all`: it takes nothing. */
async function openFailable() {
  const real = await createMemoryClient();
  const control = { failing: 'none' as 'none' | 'large' | 'all', replacements: 0 };
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: () =>
      Promise.resolve({
        ...real,
        transaction: (statements, options) => {
          const large = replacesAll(statements);
          if (large) control.replacements += 1;
          if (control.failing === 'all' || (control.failing === 'large' && large))
            return Promise.reject(new Error('disk full'));
          return real.transaction(statements, options);
        },
      }),
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  const { tracker, client } = result.database;
  // The Cash Account that the Entries point at: a Backup without it is refused before any write.
  const seeded = await tracker.write(
    saveKeys.confirmMainCurrency,
    firstRunSeed('CAD' as CurrencyCode),
  );
  expect(seeded).toEqual({ saved: true });
  const add = (id: string) =>
    tracker.write(saveKeys.entry(id as EntryId), [
      createEntryStatement(testEntry({ id: id as EntryId })),
    ]);
  const ids = async () =>
    (await client.query<{ id: string }>('SELECT id FROM entries ORDER BY id')).map(({ id }) => id);
  return { database: result.database, tracker, control, add, ids };
}

type Opened = Awaited<ReturnType<typeof openFailable>>;

/** Each prepares its press, so that a Restore brings a Backup that holds only `old`. */
const ACTIONS = [
  {
    sentOverWaiting: 0,
    name: 'a Restore',
    prepare: async ({ database }: Opened) => {
      const rawText = JSON.stringify(await buildBackupSnapshot(database.client));
      return async () => (await restoreBackupSnapshot(database, { rawText })).ok;
    },
  },
  {
    name: 'Clear this Device',
    sentOverWaiting: 1,
    prepare: ({ tracker }: Opened) =>
      Promise.resolve(() =>
        clearThisDevice(tracker).then(
          () => true,
          () => false,
        ),
      ),
  },
];

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each(ACTIONS)(
  '$name that did not save at the press (#688)',
  ({ prepare, sentOverWaiting }) => {
    it('never runs later, so an Entry added afterwards stays', async () => {
      const opened = await openFailable();
      const { control, add, ids } = opened;
      expect(await add('old')).toEqual({ saved: true });
      const press = await prepare(opened);

      control.failing = 'large';
      expect(await press()).toBe(false);
      expect(await add('newer')).toEqual({ saved: true });
      expect(await ids()).toEqual(['newer', 'old']);
      const triedBefore = control.replacements;
      expect(triedBefore).toBeGreaterThan(0);

      control.failing = 'none';
      await vi.advanceTimersByTimeAsync(RETRY_MS * 2);
      expect(await ids()).toEqual(['newer', 'old']);
      expect(control.replacements).toBe(triedBefore);
    });

    it('keeps an Entry that was already waiting', async () => {
      const opened = await openFailable();
      const { tracker, control, add, ids } = opened;
      expect(await add('old')).toEqual({ saved: true });
      const press = await prepare(opened);

      control.failing = 'all';
      expect(await add('waiting')).toEqual({ saved: false });
      expect(tracker.getState().unsavedCount).toBe(1);
      expect(await press()).toBe(false);
      // A Clear reaches storage and is turned down there; a Restore does not start (D1).
      expect(control.replacements).toBe(sentOverWaiting);

      control.failing = 'none';
      await vi.advanceTimersByTimeAsync(RETRY_MS * 2);
      expect(await ids()).toEqual(['old', 'waiting']);
    });
  },
);
