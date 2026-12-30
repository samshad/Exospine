import { useQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import { newQueryClient } from '../hooks/query-client';
import { useClearDevice } from '../hooks/use-clear-device';
import { clearThisDevice } from '../snapshot/clear-device';
import { CLEARED_KEY } from '../snapshot/device-cleared';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient, type MemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

const MARK_SQL = "SELECT COUNT(*) AS n FROM device_preferences WHERE key = 'compactPending'";

const marks = async (client: DbClient) => (await client.query<{ n: number }>(MARK_SQL))[0]?.n;

const isClear = (statements: readonly Statement[]) =>
  statements.some((statement) => statement.sql === 'DELETE FROM entries');

/** Lets work that nothing awaits run to its end. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

interface Control {
  failVacuum: boolean;
  /** Adds a statement SQLite refuses, so the whole clear transaction rolls back. */
  breakClear: boolean;
  events: string[];
  /** What was true at the moment each VACUUM reached the client. */
  atVacuum: { marks: Promise<number | undefined>; announced: boolean }[];
}

/** A real memory database behind a client that records, and can fail, what it is sent. */
async function recordingClient() {
  const real = await createMemoryClient();
  const control: Control = { failVacuum: false, breakClear: false, events: [], atVacuum: [] };
  const client: MemoryClient = {
    ...real,
    query: (sql, params) => {
      if (sql === 'SELECT 1 AS mounted') control.events.push('query');
      if (sql !== 'VACUUM') return real.query(sql, params);
      control.events.push('vacuum');
      // Read now: the memory client runs a query at the moment it is called.
      control.atVacuum.push({
        marks: marks(real),
        announced: localStorage.getItem(CLEARED_KEY) !== null,
      });
      if (control.failVacuum) return Promise.reject(new Error('database or disk is full'));
      return real.query(sql, params);
    },
    transaction: async (statements) => {
      if (!isClear(statements)) return real.transaction(statements);
      await real.transaction(
        control.breakClear ? [...statements, { sql: 'DELETE FROM no_such_table' }] : statements,
      );
      control.events.push('clear');
    },
  };
  return { client, real, control };
}

async function start(client: DbClient) {
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: () => Promise.resolve(client),
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error(`database did not start: ${result.kind}`);
  return result.database;
}

async function markedDatabase() {
  const recording = await recordingClient();
  await start(recording.client);
  await recording.real.transaction([
    { sql: "INSERT INTO device_preferences (key, value) VALUES ('compactPending', '1')" },
  ]);
  return recording;
}

beforeEach(() => {
  localStorage.clear();
  window.sessionStorage.clear();
});

describe('the mark a clear leaves', () => {
  it('is written by the clear transaction', async () => {
    const { client, real } = await recordingClient();
    const database = await start(client);

    await clearThisDevice(database.tracker);

    expect(await marks(real)).toBe(1);
  });

  it('is not written when the clear transaction fails', async () => {
    const { client, real, control } = await recordingClient();
    const database = await start(client);
    control.breakClear = true;

    await expect(clearThisDevice(database.tracker)).rejects.toBeInstanceOf(StorageError);
    database.tracker.stop();

    expect(await marks(real)).toBe(0);
  });
});

describe('the VACUUM right after a clear', () => {
  it('may fail without the clear failing, and the mark stays', async () => {
    const { client, real, control } = await recordingClient();
    const database = await start(client);
    control.failVacuum = true;
    const queryClient = newQueryClient();
    queryClient.setQueryData(['held'], 'old');
    const onResetBookScope = vi.fn();
    const { result } = renderHook(() => useClearDevice({ onResetBookScope }), {
      wrapper: wrapperFor(database, queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync();
      await settle();
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(control.events).toContain('vacuum');
    expect(onResetBookScope).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(['held'])).toBeUndefined();
    expect(database.tracker.getState()).toMatchObject({ status: 'idle', unsavedCount: 0 });
    expect(await marks(real)).toBe(1);
  });

  it('reaches the client after other tabs are told and before any query of the reset', async () => {
    const { client, real, control } = await recordingClient();
    const database = await start(client);
    const { result } = renderHook(
      () => ({
        clear: useClearDevice(),
        mounted: useQuery({
          queryKey: ['mounted'],
          queryFn: () => database.client.query('SELECT 1 AS mounted'),
        }),
      }),
      { wrapper: wrapperFor(database, newQueryClient()) },
    );
    await waitFor(() => {
      expect(result.current.mounted.isSuccess).toBe(true);
    });
    control.events.length = 0;

    await act(async () => {
      await result.current.clear.mutateAsync();
      await settle();
    });

    expect(control.events).toEqual(['clear', 'vacuum', 'query']);
    expect(control.atVacuum.map((seen) => seen.announced)).toEqual([true]);
    // The mark outlives the VACUUM's start and goes once it has finished.
    expect(await control.atVacuum[0]?.marks).toBe(1);
    expect(await marks(real)).toBe(0);
  });
});

describe('a start that finds the mark', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('deletes the mark, then sends one VACUUM', async () => {
    const { client, control } = await markedDatabase();

    await start(client);
    await settle();

    expect(control.atVacuum).toHaveLength(1);
    expect(await control.atVacuum[0]?.marks).toBe(0);
  });

  it('is ready when that VACUUM fails, and the next start sends none', async () => {
    const { client, control } = await markedDatabase();
    control.failVacuum = true;

    // `start` throws unless the result is `ready`.
    await start(client);
    await settle();
    expect(control.atVacuum).toHaveLength(1);
    await start(client);
    await settle();

    expect(control.atVacuum).toHaveLength(1);
  });
});

describe('a start without the mark', () => {
  it('sends no VACUUM', async () => {
    const { client, control } = await recordingClient();

    await start(client);
    await start(client);
    await settle();

    expect(control.events).not.toContain('vacuum');
  });
});
