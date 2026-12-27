// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { createAfterSteps } from '../save/after-steps';
import { saveKeys } from '../save/save-keys';
import { createSaveTracker } from '../save/save-tracker';
import { createMemoryStorage } from '../testing/memory-storage';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const after = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** What a promise came to so far. */
function watch<T>(promise: Promise<T>) {
  const seen: { value?: T } = {};
  void promise.then((value) => (seen.value = value));
  return seen;
}

describe('idle: the after-steps have ended (#688)', () => {
  const create = () => createAfterSteps(() => undefined);

  it('is true at once when no step is open, with no timer', async () => {
    await expect(create().idle(5000)).resolves.toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('counts a step that ends with an error as ended, and leaves no timer', async () => {
    const steps = create();
    void steps
      .run(async () => {
        await after(100);
        throw new Error('no');
      })
      .catch(() => undefined);
    const idle = watch(steps.idle(5000));
    await vi.advanceTimersByTimeAsync(99);
    expect(idle.value).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(idle.value).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('waits for a step that an open one started', async () => {
    const steps = create();
    void steps.run(async () => {
      await after(100);
      void steps.run(() => after(100));
    });
    const idle = watch(steps.idle(5000));
    await vi.advanceTimersByTimeAsync(199);
    expect(idle.value).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(idle.value).toBe(true);
  });

  it('is false at the limit, without waking or ending the step', async () => {
    const steps = create();
    const seen = { woken: false, ending: () => false };
    void steps.run(async (step) => {
      seen.ending = step.ending;
      await step.wait(30_000);
      seen.woken = true;
    });
    const idle = watch(steps.idle(5000));
    await vi.advanceTimersByTimeAsync(5000);
    expect(idle.value).toBe(false);
    expect(seen.woken).toBe(false);
    expect(seen.ending()).toBe(false);
    // Only the step's own wait.
    expect(vi.getTimerCount()).toBe(1);
  });
});

/** A tracker over storage that runs `onSend` and then answers, or refuses. */
function tracker(onSend: (statements: readonly Statement[]) => unknown = () => undefined) {
  const storage = { refusing: false };
  const client: DbClient = {
    query: () => Promise.resolve([]),
    transaction: async (statements) => {
      await onSend(statements);
      if (storage.refusing) throw new Error('disk busy');
    },
    close: () => Promise.resolve(),
  };
  return { storage, saves: createSaveTracker({ client, storage: createMemoryStorage() }) };
}

const write = (name: string) => [{ sql: name }];

describe('settle: saved, and nothing left that may write (#688)', () => {
  it('is false when a change stays unsaved', async () => {
    const { storage, saves } = tracker();
    storage.refusing = true;
    await saves.write(saveKeys.preference('one'), write('one'));
    await expect(saves.settle(5000)).resolves.toBe(false);
  });

  it('saves what a step wrote as it ended', async () => {
    const sent: string[] = [];
    const { saves } = tracker((statements) => sent.push(statements[0]?.sql ?? ''));
    void saves.after(async () => {
      await after(100);
      void saves.write(saveKeys.preference('late'), write('late'));
    });
    const settled = watch(saves.settle(5000));
    await vi.advanceTimersByTimeAsync(100);
    expect(settled.value).toBe(true);
    expect(sent).toEqual(['late']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is false when what a step wrote as it ended stays unsaved', async () => {
    const { storage, saves } = tracker();
    void saves.after(async () => {
      await after(100);
      storage.refusing = true;
      void saves.write(saveKeys.preference('late'), write('late'));
    });
    const settled = watch(saves.settle(5000));
    await vi.advanceTimersByTimeAsync(100);
    expect(settled.value).toBe(false);
  });

  /**
   * `settle(5000)` over two rounds: a step of 3000, then one of `second` ms that is opened by the
   * save of what the first one wrote. That save answers 100 ms after the first step ended.
   */
  function twoRounds(second: number) {
    const { saves } = tracker(async (statements) => {
      if (statements[0]?.sql !== 'late') return;
      await after(100);
      void saves.after(() => after(second));
    });
    void saves.after(async () => {
      await after(3000);
      void saves.write(saveKeys.preference('late'), write('late'));
    });
    return watch(saves.settle(5000));
  }

  it('has one deadline for all the rounds of waiting', async () => {
    const settled = twoRounds(3000);
    // 5000 on the steps, and the 100 that the save took.
    await vi.advanceTimersByTimeAsync(5099);
    expect(settled.value).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled.value).toBe(false);
  });

  it('does not wait longer because the clock was set back', async () => {
    const settled = twoRounds(10_000);
    await vi.advanceTimersByTimeAsync(1000);
    vi.setSystemTime(Date.now() - 3_600_000);
    // The first round then counts as nothing: the whole limit is left for the second, no more.
    await vi.advanceTimersByTimeAsync(2000 + 100 + 5000);
    expect(settled.value).toBe(false);
  });
});
