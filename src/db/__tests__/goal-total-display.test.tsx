import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useGoalTotalDisplay } from '../goals';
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

describe('useGoalTotalDisplay (story 53)', () => {
  it('defaults to remaining, then reads back what was written', async () => {
    const database = await openDatabase();
    const { result } = renderHook(() => useGoalTotalDisplay(), {
      wrapper: wrapperFor(database),
    });
    expect(result.current[0]).toBe('remaining');
    act(() => {
      void result.current[1]('saved');
    });
    await waitFor(() => {
      expect(result.current[0]).toBe('saved');
    });
    act(() => {
      void result.current[1]('remaining');
    });
    await waitFor(() => {
      expect(result.current[0]).toBe('remaining');
    });
  });
});

describe('useGoalTotalDisplay setter', () => {
  it('resolves once the write is saved, so a caller can flash Saved after it', async () => {
    const database = await openDatabase();
    const { result } = renderHook(() => useGoalTotalDisplay(), {
      wrapper: wrapperFor(database),
    });
    let saved = false;
    let write: Promise<void> = Promise.resolve();
    act(() => {
      write = result.current[1]('saved').then(() => {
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
      expect(result.current[0]).toBe('saved');
    });
  });
});
