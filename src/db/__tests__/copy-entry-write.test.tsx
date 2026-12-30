import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useCopyEntry } from '../hooks/use-copy-writes';
import { getEntry } from '../repositories/entries-repository';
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

describe('useCopyEntry', () => {
  it('writes the copy as one new Entry', async () => {
    const database = await openDatabase();
    const wrapper = wrapperFor(database);
    const { result } = renderHook(() => useCopyEntry(), { wrapper });
    const copy = testEntry();
    await act(() => result.current.mutateAsync(copy));
    expect(await getEntry(database.client, copy.id)).toEqual(copy);
  });
});
