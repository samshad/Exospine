import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { seedSaved } from '@/test/seed-saved';
import type { DbClient } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import { queryKeys } from '../hooks/query-keys';
import { useClearDevice } from '../hooks/use-clear-device';
import { useStoragePersistence } from '../hooks/use-storage-persistence';
import { setDevicePreferenceStatement } from '../repositories/device-preferences-repository';
import { saveKeys } from '../save/save-keys';
import { HOME_BOOK_SQL } from '../schema/home-book';
import { LOST_KEY, RETRY_MS, UNSAVED_KEY } from '../save/save-tracker';
import { SYNCED_BACKUP_TABLES } from '@/domain';
import { clearDeviceStatements, clearThisDevice } from '../snapshot/clear-device';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { buildFormatSample } from '../testing/format-sample';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

async function openDatabase(
  storage = createMemoryStorage(),
  wrap: (client: DbClient) => DbClient = (client) => client,
  image?: Uint8Array,
) {
  const client = wrap(await createMemoryClient(image));
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: () => Promise.resolve(client),
    requestPersistence: () => Promise.resolve(),
    storage,
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  return { database: result.database, client, storage };
}

describe('clearDeviceStatements', () => {
  it('clears every synced table once, the Budget tables among them, plus local tables', () => {
    const sql = clearDeviceStatements().map((statement) => statement.sql);
    const expected = [
      ...SYNCED_BACKUP_TABLES,
      'device_preferences',
      'sync_state',
      'sync_changes',
    ].map((table) => `DELETE FROM ${table}`);
    // The two other statements: Home back after the deletes, and last the mark that a VACUUM is
    // still owed.
    const mark = setDevicePreferenceStatement('compactPending', '1');
    expect(sql.slice().sort()).toEqual([...expected, HOME_BOOK_SQL, mark.sql].sort());
    expect(sql.indexOf('DELETE FROM sync_state')).toBeLessThan(sql.indexOf('DELETE FROM accounts'));
    expect(sql.indexOf(HOME_BOOK_SQL)).toBeGreaterThan(sql.indexOf('DELETE FROM books'));
    expect(clearDeviceStatements().at(-1)).toEqual(mark);
    expect(sql).toContain('DELETE FROM budgets');
    expect(sql).toContain('DELETE FROM budget_category_limits');
    expect(sql).toContain('DELETE FROM goals');
    expect(sql).toContain('DELETE FROM loans');
  });
});

describe('clearThisDevice', () => {
  it('clears all local tables and device_preferences while keeping schema_migrations', async () => {
    const storage = createMemoryStorage({ [LOST_KEY]: '2' });
    const sample = await buildFormatSample();
    const { database, client } = await openDatabase(storage, undefined, sample.database);
    const count = async (table: string) => {
      const rows = await client.query<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM ${table}`);
      return rows[0]?.cnt;
    };

    for (const table of [...SYNCED_BACKUP_TABLES, 'device_preferences']) {
      // Home is one of the Books, so a business Book has to be there beside it.
      expect(await count(table), table).toBeGreaterThan(table === 'books' ? 1 : 0);
    }

    // The watch on counted balances (#702) goes too: only the clear's mark is left below.
    await client.transaction([setDevicePreferenceStatement('countedBalances', '{}')]);
    await clearThisDevice(database.tracker);

    for (const table of SYNCED_BACKUP_TABLES) {
      expect(await count(table), table).toBe(table === 'books' ? 1 : 0);
    }
    expect(await client.query('SELECT id FROM books')).toEqual([{ id: 'home' }]);
    // Only the clear's own mark is left.
    expect(await client.query('SELECT key, value FROM device_preferences')).toEqual([
      { key: 'compactPending', value: '1' },
    ]);

    const migrations = await client.query<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM schema_migrations',
    );
    expect(migrations[0]?.cnt).toBeGreaterThan(0);

    expect(database.tracker.getState()).toMatchObject({
      status: 'idle',
      unsavedCount: 0,
      lostFromLastSession: 0,
      failedSinceIdle: false,
    });
    expect(storage.get(UNSAVED_KEY)).toBe('0');
    expect(storage.get(LOST_KEY)).toBeNull();
  });

  it('rejects when SaveTracker is stopped', async () => {
    const { database } = await openDatabase();
    database.tracker.stop();

    await expect(clearThisDevice(database.tracker)).rejects.toThrow(/another tab/i);
  });
});

describe('useClearDevice', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('clears the database, resets query cache, and invokes onResetBookScope', async () => {
    const { database, client } = await openDatabase();
    await seedSaved(
      database.tracker.write(saveKeys.preference('pref'), [
        { sql: `INSERT INTO device_preferences (key, value) VALUES ('onboardingDone', 'true')` },
      ]),
    );

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(queryKeys.mainCurrency, 'USD');
    const onResetBookScope = vi.fn();

    const { result } = renderHook(() => useClearDevice({ onResetBookScope }), {
      wrapper: wrapperFor(database, queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync();
      // The clean-up that nothing awaits: it removes the clear's mark again.
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(await client.query('SELECT key, value FROM device_preferences')).toEqual([]);
    expect(queryClient.getQueryData(queryKeys.mainCurrency)).toBeUndefined();
    expect(onResetBookScope).toHaveBeenCalledTimes(1);
  });

  it('marks the clear and empties the session parts only at a press that saved it', async () => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    const control = { failing: false };
    const { database } = await openDatabase(createMemoryStorage(), (client) => ({
      ...client,
      transaction: (statements) =>
        control.failing ? Promise.reject(new Error('disk full')) : client.transaction(statements),
    }));
    window.sessionStorage.setItem('entries-filter:k1', 'therapist');
    const onResetBookScope = vi.fn();
    const { result } = renderHook(() => useClearDevice({ onResetBookScope }), {
      wrapper: wrapperFor(database),
    });

    vi.useFakeTimers();
    control.failing = true;
    await act(async () => {
      await expect(result.current.mutateAsync()).rejects.toBeInstanceOf(StorageError);
    });
    expect(window.localStorage.getItem('exospine.clearedMark')).toBeNull();
    expect(window.sessionStorage.getItem('entries-filter:k1')).toBe('therapist');
    expect(onResetBookScope).not.toHaveBeenCalled();

    control.failing = false;
    await act(() => vi.advanceTimersByTimeAsync(RETRY_MS));
    expect(window.localStorage.getItem('exospine.clearedMark')).toBeNull();
    expect(window.sessionStorage.getItem('entries-filter:k1')).toBe('therapist');
    expect(onResetBookScope).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(window.localStorage.getItem('exospine.clearedMark')).not.toBeNull();
    expect(window.sessionStorage.getItem('entries-filter:k1')).toBeNull();
    expect(onResetBookScope).toHaveBeenCalledTimes(1);
  });
});

describe('useStoragePersistence', () => {
  const originalStorage = Object.getOwnPropertyDescriptor(navigator, 'storage');

  afterEach(() => {
    if (originalStorage) {
      Object.defineProperty(navigator, 'storage', originalStorage);
    } else {
      Reflect.deleteProperty(navigator, 'storage');
    }
  });

  it('reports persisted state and requests persistence cleanly', async () => {
    const persisted = vi.fn().mockResolvedValue(false);
    const persist = vi.fn().mockResolvedValue(true);
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { persisted, persist },
    });

    const { result } = renderHook(() => useStoragePersistence());

    await waitFor(() => {
      expect(result.current.persisted).toBe(false);
    });
    expect(result.current.supported).toBe(true);
    expect(persisted).toHaveBeenCalledTimes(1);

    let granted = false;
    await act(async () => {
      granted = await result.current.requestPersistence();
    });

    expect(granted).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(result.current.persisted).toBe(true);
  });

  it('handles missing navigator.storage gracefully', () => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: undefined,
    });

    const { result } = renderHook(() => useStoragePersistence());

    expect(result.current.supported).toBe(false);
    expect(result.current.persisted).toBeNull();
    expect(result.current.isPending).toBe(false);
  });
});
