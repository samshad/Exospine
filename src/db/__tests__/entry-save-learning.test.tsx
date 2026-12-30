import type { CategoryId, EntryId, SavedTitle, SavedTitleId } from '@/domain';
import { utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useSaveEntry } from '../hooks/use-entries';
import { listSavedTitles } from '../repositories/saved-titles-repository';
import { type Database, startDatabase } from '../startup/start-database';
import { testEntry } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

async function openDatabase(): Promise<Database> {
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

const learnedTitle: SavedTitle = {
  id: 'learned-1' as SavedTitleId,
  pattern: 'Star',
  matchMode: 'contains',
  categoryId: 'cat-groceries' as CategoryId,
  subcategoryId: null,
  sortOrder: 0,
  createdAt: utcMillis(5),
};

describe('useSaveEntry with a learned Saved Title', () => {
  it('writes the Entry and the Saved Title in one batch', async () => {
    const database = await openDatabase();
    const wrapper = wrapperFor(database);
    const { result } = renderHook(() => useSaveEntry(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        next: [],
        entry: testEntry(),
        isNew: true,
        learned: { action: 'create', title: learnedTitle },
      }),
    );
    expect((await listSavedTitles(database.client)).map((t) => t.pattern)).toEqual(['Star']);
  });

  it('writes the next occurrences in the same batch, and none when the write fails', async () => {
    const database = await openDatabase();
    const { result } = renderHook(() => useSaveEntry(), { wrapper: wrapperFor(database) });
    const next = testEntry({ id: 'next-1' as EntryId });
    await act(() =>
      result.current.mutateAsync({ next: [next], entry: testEntry(), isNew: true, learned: null }),
    );
    const count = async () =>
      (await database.client.query<{ n: number }>('SELECT COUNT(*) AS n FROM entries'))[0]?.n;
    expect(await count()).toBe(2);
    // A next occurrence that storage refuses fails the batch; nothing new stays.
    await act(() =>
      result.current
        .mutateAsync({
          next: [testEntry({ id: 'next-2' as EntryId, title: null as never })],
          entry: testEntry({ id: 'entry-2' as EntryId }),
          isNew: true,
          learned: null,
        })
        .catch(() => undefined),
    );
    expect(await count()).toBe(2);
  });
});
