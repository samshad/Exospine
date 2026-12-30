// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { newQueryClient, writeGateOf } from '../hooks/query-client';
import type { SaveState } from '../save/save-state';
import { SYNC_ACTION_KEY, createWriteGate, isSyncAction } from '../sync/write-gate';

const quietTracker = (overrides?: {
  settle?: (ms: number) => Promise<boolean>;
  unsavedCount?: number;
}) => ({
  settle: overrides?.settle ?? (() => Promise.resolve(true)),
  getState: (): SaveState => ({
    stopped: false,
    status: 'idle',
    unsavedCount: overrides?.unsavedCount ?? 0,
    failedSinceIdle: false,
    lostFromLastSession: 0,
  }),
});

const signal = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const requireGate = (client: ReturnType<typeof newQueryClient>) => {
  const gate = writeGateOf(client);
  if (!gate) throw new Error('expected writeGate on newQueryClient()');
  return gate;
};

afterEach(() => {
  vi.useRealTimers();
});

describe('write-gate and newQueryClient MutationCache', () => {
  it('holds normal mutations behind the gate before mutationFn runs and releases in finally', async () => {
    const queryClient = newQueryClient();
    const gate = requireGate(queryClient);

    const events: string[] = [];
    const gateWork = signal();

    const mergePromise = gate.whenQuiet(quietTracker(), async () => {
      events.push('merge-start');
      await gateWork.promise;
      events.push('merge-end');
      return 'merged';
    });

    await Promise.resolve();
    await Promise.resolve();
    expect(events).toEqual(['merge-start']);

    const mutation = queryClient.getMutationCache().build(queryClient, {
      mutationFn: () => {
        events.push('mutation-fn');
        return Promise.resolve('saved');
      },
    });
    const mutPromise = mutation.execute(undefined);

    await Promise.resolve();
    await Promise.resolve();
    expect(events).toEqual(['merge-start']);

    gateWork.resolve();
    expect(await mergePromise).toEqual({ value: 'merged' });
    expect(await mutPromise).toBe('saved');
    expect(events).toEqual(['merge-start', 'merge-end', 'mutation-fn']);
  });

  it('releases the gate in finally even when work throws', async () => {
    const queryClient = newQueryClient();
    const gate = requireGate(queryClient);

    await expect(
      gate.whenQuiet(quietTracker(), () => Promise.reject(new Error('boom'))),
    ).rejects.toThrow('boom');

    const ran = await queryClient
      .getMutationCache()
      .build(queryClient, { mutationFn: () => Promise.resolve('after-error') })
      .execute(undefined);
    expect(ran).toBe('after-error');
  });

  it('returns null immediately when settle is false and unsavedCount > 0 (Boss-Man #10)', async () => {
    vi.useFakeTimers();
    const gate = createWriteGate(() => 0);
    const work = vi.fn(() => Promise.resolve('should-not-run'));
    const tracker = quietTracker({ settle: () => Promise.resolve(false), unsavedCount: 2 });

    const result = await gate.whenQuiet(tracker, work);
    expect(result).toBeNull();
    expect(work).not.toHaveBeenCalled();
  });

  it('excludes SYNC_ACTION_KEY from count and does not hold it back', async () => {
    expect(isSyncAction(SYNC_ACTION_KEY)).toBe(true);
    expect(isSyncAction(['other'])).toBe(false);
    expect(isSyncAction(undefined)).toBe(false);

    const queryClient = newQueryClient();
    const gate = requireGate(queryClient);

    const syncActionDone = signal();
    const syncMut = queryClient.getMutationCache().build(queryClient, {
      mutationKey: SYNC_ACTION_KEY,
      mutationFn: async () => {
        await syncActionDone.promise;
        return 'cleared';
      },
    });
    const syncMutPromise = syncMut.execute(undefined);
    await Promise.resolve();

    const gateWork = signal();
    const mergePromise = gate.whenQuiet(quietTracker(), async () => {
      await gateWork.promise;
      return 'ok';
    });
    await Promise.resolve();
    await Promise.resolve();

    const fastSync = await queryClient
      .getMutationCache()
      .build(queryClient, {
        mutationKey: SYNC_ACTION_KEY,
        mutationFn: () => Promise.resolve('not-held'),
      })
      .execute(undefined);
    expect(fastSync).toBe('not-held');

    gateWork.resolve();
    syncActionDone.resolve();
    expect(await mergePromise).toEqual({ value: 'ok' });
    expect(await syncMutPromise).toBe('cleared');
  });

  it('gives up quietly after 10 s when a local save stays in flight', async () => {
    vi.useFakeTimers();
    const gate = createWriteGate(() => 1);
    const work = vi.fn(() => Promise.resolve('nope'));

    const pending = gate.whenQuiet(quietTracker(), work);
    await vi.advanceTimersByTimeAsync(10_500);

    expect(await pending).toBeNull();
    expect(work).not.toHaveBeenCalled();
  });

  it('opens the gate after 15 s if work hangs', async () => {
    vi.useFakeTimers();
    const gate = createWriteGate(() => 0);
    const never = new Promise<void>(() => undefined);

    void gate.whenQuiet(quietTracker(), () => never);
    await vi.advanceTimersByTimeAsync(0);

    let unblocked = false;
    const held = gate.hold(['entry']);
    expect(held).toBeDefined();
    void held?.then(() => {
      unblocked = true;
    });

    await vi.advanceTimersByTimeAsync(14_000);
    expect(unblocked).toBe(false);

    await vi.advanceTimersByTimeAsync(1_500);
    expect(unblocked).toBe(true);
  });
});
