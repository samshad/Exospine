/** An idle Entry query (no id, no group) keeps its data to itself (#127). */
import { type AccountId, type Entry, type EntryId, minorUnits, utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useEntry, useSaveTransfer, useTransferHalves } from '@/db';
import { wrapperFor } from '@/db/testing';

import { newQueryClient } from '../hooks/query-client';
import { createEntryStatement } from '../repositories/entries-repository';
import type { EntryEditFields } from '../repositories/entry-columns';
import { type Database, startDatabase } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';

const A = 'a' as AccountId;
const B = 'b' as AccountId;

/** A started database that holds the Transfer 't': 't-out' from A, 't-in' to B. */
async function openDatabase(): Promise<Database> {
  const memory = await createMemoryClient();
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: () => Promise.resolve(memory),
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  await memory.transaction([A, B].map((id) => accountStatement(testAccount({ id, name: id }))));
  await memory.transaction(testTransfer('t', A, B).map(createEntryStatement), { unchecked: true });
  return result.database;
}

/** Both hooks in one render, on one cache. The fields are read here so each change renders. */
async function mount(id: EntryId | null, group: string | null) {
  const database = await openDatabase();
  const queryClient = newQueryClient();
  const view = renderHook(
    () => {
      const entry = useEntry(id);
      const halves = useTransferHalves(group);
      return {
        entry: {
          data: entry.data,
          fetchStatus: entry.fetchStatus,
          isFetched: entry.isFetched,
          refetch: entry.refetch,
        },
        halves: {
          data: halves.data,
          fetchStatus: halves.fetchStatus,
          isFetched: halves.isFetched,
          refetch: halves.refetch,
        },
        save: useSaveTransfer(),
      };
    },
    { wrapper: wrapperFor(database, queryClient) },
  );
  return { ...view, queryClient };
}

/** Time for a wrongly started read of the memory database to begin and end. */
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 200)));

describe('the Entry queries with nothing asked for', () => {
  it('do not read by themselves', async () => {
    const { result } = await mount(null, null);
    await settle();

    for (const query of [result.current.entry, result.current.halves]) {
      expect(query.fetchStatus).toBe('idle');
      expect(query.isFetched).toBe(false);
      expect(query.data).toBeUndefined();
    }
  });

  it('keep a refetch of the halves away from the Entry', async () => {
    const { result } = await mount(null, null);

    await act(() => result.current.halves.refetch());
    await waitFor(() => {
      expect(result.current.halves.data).toEqual([]);
    });

    expect(Array.isArray(result.current.entry.data)).toBe(false);
  });

  it('keep a refetch of the Entry away from the halves', async () => {
    const { result } = await mount(null, null);

    await act(() => result.current.entry.refetch());
    await waitFor(() => {
      expect(result.current.entry.data).toBeNull();
    });

    expect(result.current.halves.data).not.toBeNull();
  });

  it("do not sit on the key ['entries']", async () => {
    const { queryClient } = await mount(null, null);
    await settle();

    const keys = queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys).not.toContainEqual(['entries']);
    // One cache entry for each hook: they share none.
    expect(keys.length).toBeGreaterThanOrEqual(2);
  });
});

describe('the Entry queries with an id and a group', () => {
  it('return the stored rows, and a save refreshes both', async () => {
    const { result } = await mount('t-out' as EntryId, 't');
    await waitFor(() => {
      expect(result.current.entry.data).toMatchObject({ id: 't-out' });
      expect(result.current.halves.data).toMatchObject([{ id: 't-out' }, { id: 't-in' }]);
    });

    const [out, into] = result.current.halves.data ?? [];
    if (out === undefined || into === undefined) throw new Error('no halves');
    const nine = minorUnits(900);
    if (!nine.ok) throw new Error('fixture');
    const edit = (half: Entry): Entry => ({
      ...half,
      title: 'Edited',
      amount: nine.value,
      updatedAt: utcMillis(8_000),
    });
    const fields: EntryEditFields = ['title', 'amount'];
    await act(() =>
      result.current.save.mutateAsync({
        kind: 'edit',
        next: [],
        halves: [edit(out), edit(into)],
        fields,
      }),
    );

    await waitFor(() => {
      expect(result.current.entry.data).toMatchObject({ title: 'Edited', amount: 900 });
      expect(result.current.halves.data).toMatchObject([
        { title: 'Edited', amount: 900 },
        { title: 'Edited', amount: 900 },
      ]);
    });
  });
});
