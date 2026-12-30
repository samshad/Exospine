import { onlineManager } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { testEntry, wrapperFor } from '@/db/testing';

import { useSetDevicePreference } from '../hooks/use-device-preference';
import { useSaveEntry } from '../hooks/use-entries';
import { useDeleteGoal } from '../hooks/use-goal-delete';
import { useCreateGoal } from '../hooks/use-goal-writes';
import { useGoals } from '../hooks/use-goals';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { testGoal } from '../testing/goal-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';

afterEach(() => {
  vi.restoreAllMocks();
  act(() => {
    onlineManager.setOnline(true);
  });
});

/** Renders `hook` with the client the app makes. */
async function withDatabase<T>(hook: () => T) {
  const started = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: createMemoryClient,
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (started.kind !== 'ready') throw new Error('database did not start');
  const { database } = started;
  return { database, ...renderHook(hook, { wrapper: wrapperFor(database) }) };
}

const goOffline = () => {
  act(() => {
    onlineManager.setOnline(false);
  });
};

/** Starts `run` offline and waits until it has finished, still offline. */
async function finishesOffline(run: () => Promise<unknown>) {
  goOffline();
  const done = vi.fn();
  act(() => {
    void run().then(done);
  });
  await waitFor(() => {
    expect(done).toHaveBeenCalledTimes(1);
  });
  expect(onlineManager.isOnline()).toBe(false);
}

describe('newQueryClient: a write does not wait for a connection', () => {
  it('creates a Goal offline', async () => {
    const { database, result } = await withDatabase(() => useCreateGoal());
    const write = vi.spyOn(database.tracker, 'write');
    await finishesOffline(() => result.current.mutateAsync(testGoal()));
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('deletes a Goal offline', async () => {
    const { database, result } = await withDatabase(() => ({
      create: useCreateGoal(),
      remove: useDeleteGoal(),
    }));
    const goal = testGoal();
    await act(() => result.current.create.mutateAsync(goal));
    const write = vi.spyOn(database.tracker, 'write');
    await finishesOffline(() => result.current.remove.mutateAsync({ goalId: goal.id }));
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('saves an Entry offline', async () => {
    const { database, result } = await withDatabase(() => useSaveEntry());
    const write = vi.spyOn(database.tracker, 'write');
    await finishesOffline(() =>
      result.current.mutateAsync({ entry: testEntry(), isNew: true, learned: null, next: [] }),
    );
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('stores a device preference offline', async () => {
    const { database, result } = await withDatabase(() => useSetDevicePreference());
    const write = vi.spyOn(database.tracker, 'write');
    await finishesOffline(() => result.current.mutateAsync({ key: 'onboardingDone', value: '1' }));
    expect(write).toHaveBeenCalledTimes(1);
  });
});

describe('newQueryClient: a read does not wait for a connection', () => {
  it('refreshes the list after a save that was running when the connection dropped', async () => {
    const { database, result } = await withDatabase(() => ({
      list: useGoals(),
      create: useCreateGoal(),
    }));
    await waitFor(() => {
      expect(result.current.list.data).toEqual([]);
    });
    const real = database.tracker.write.bind(database.tracker);
    vi.spyOn(database.tracker, 'write').mockImplementation(async (key, statements) => {
      onlineManager.setOnline(false);
      return real(key, statements);
    });
    act(() => {
      void result.current.create.mutateAsync(testGoal());
    });
    await waitFor(() => {
      expect(result.current.list.data).toHaveLength(1);
    });
    expect(onlineManager.isOnline()).toBe(false);
  });
});
