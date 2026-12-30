import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useLoanHeroShows } from '../loans';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

async function openDatabase() {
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

describe('useLoanHeroShows ', () => {
  it('defaults to left, then reads back what was written', async () => {
    const database = await openDatabase();
    const { result } = renderHook(() => useLoanHeroShows(), {
      wrapper: wrapperFor(database),
    });
    expect(result.current[0]).toBe('left');
    act(() => {
      void result.current[1]('total');
    });
    await waitFor(() => {
      expect(result.current[0]).toBe('total');
    });
    act(() => {
      void result.current[1]('left');
    });
    await waitFor(() => {
      expect(result.current[0]).toBe('left');
    });
  });
});

describe('useLoanHeroShows setter', () => {
  it('resolves once the write is saved, so a caller can flash Saved after it', async () => {
    const database = await openDatabase();
    const { result } = renderHook(() => useLoanHeroShows(), {
      wrapper: wrapperFor(database),
    });
    let saved = false;
    let write: Promise<void> = Promise.resolve();
    act(() => {
      write = result.current[1]('total').then(() => {
        saved = true;
      });
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(saved).toBe(false);
    await act(async () => {
      await write;
    });
    expect(saved).toBe(true);
    await waitFor(() => {
      expect(result.current[0]).toBe('total');
    });
  });
});
