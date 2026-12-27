// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { saveKeys } from '../save/save-keys';
import { createSaveTracker, RETRY_MS, UNSAVED_KEY } from '../save/save-tracker';
import { createMemoryStorage } from '../testing/memory-storage';

const key = saveKeys.preference('a');
const stmt = (sql: string): Statement => ({ sql });

function failingClient() {
  const control = { failing: true };
  const client: DbClient = {
    query: () => Promise.resolve([]),
    transaction: () =>
      control.failing ? Promise.reject(new Error('disk full')) : Promise.resolve(),
    close: () => Promise.resolve(),
  };
  return { client, control };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Save Tracker settled', () => {
  it('settles true once a retried change saves', async () => {
    const { client, control } = failingClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const statements = [stmt('A')];
    await tracker.write(key, statements);
    const settled = tracker.settled(key, statements);
    control.failing = false;
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    await expect(settled).resolves.toBe(true);
  });

  it('settles true at once for a change that is not pending', async () => {
    const { client } = failingClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    await expect(tracker.settled(key, [stmt('A')])).resolves.toBe(true);
  });

  it('settles true when a newer copy replaces the pending one', async () => {
    const { client } = failingClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const first = [stmt('A')];
    await tracker.write(key, first);
    const settled = tracker.settled(key, first);
    void tracker.write(key, [stmt('B')]);
    await expect(settled).resolves.toBe(true);
  });

  it('settles false when the tracker stops with the change pending', async () => {
    const { client } = failingClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const statements = [stmt('A')];
    await tracker.write(key, statements);
    const settled = tracker.settled(key, statements);
    tracker.stop();
    await expect(settled).resolves.toBe(false);
  });

  it('settles false when asked after the tracker stopped with the change pending', async () => {
    const { client } = failingClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const statements = [stmt('A')];
    await tracker.write(key, statements);
    tracker.stop();
    await expect(tracker.settled(key, statements)).resolves.toBe(false);
  });

  it('settles false on reset', async () => {
    const { client } = failingClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const statements = [stmt('A')];
    await tracker.write(key, statements);
    const settled = tracker.settled(key, statements);
    tracker.reset();
    await expect(settled).resolves.toBe(false);
  });
});

describe('the late step of a kept change', () => {
  /** Keeps one copy per `[key, sql]` while storage fails; `ran` lists the late steps that ran. */
  async function kept(copies: readonly (readonly [string, string])[]) {
    const { client, control } = failingClient();
    const storage = createMemoryStorage();
    const tracker = createSaveTracker({ client, storage });
    const ran: string[] = [];
    const settled: Promise<boolean>[] = [];
    for (const [name, sql] of copies) {
      const statements = [stmt(sql)];
      const copyKey = saveKeys.preference(name);
      await tracker.write(copyKey, statements);
      settled.push(
        tracker.settled(copyKey, statements, () => {
          ran.push(sql);
          return Promise.resolve();
        }),
      );
    }
    return { control, storage, tracker, ran, settled };
  }

  it('is skipped for a copy that a newer one replaced, which still settles true', async () => {
    const { control, storage, tracker, ran, settled } = await kept([
      ['a', 'A1'],
      ['a', 'A2'],
    ]);
    await expect(settled[0]).resolves.toBe(true);
    expect(ran).toEqual([]);
    expect(tracker.getState().unsavedCount).toBe(1);
    expect(storage.get(UNSAVED_KEY)).toBe('1');
    control.failing = false;
    await tracker.finish();
    expect(ran).toEqual(['A2']);
    await expect(settled[1]).resolves.toBe(true);
    expect(tracker.getState()).toMatchObject({ unsavedCount: 0, failedSinceIdle: false });
    expect(storage.get(UNSAVED_KEY)).toBe('0');
  });

  it('does not keep a handover waiting when it was skipped', async () => {
    const { tracker, ran } = await kept([
      ['a', 'A1'],
      ['a', 'A2'],
    ]);
    await tracker.finish();
    expect(ran).toEqual([]);
  });

  it('runs for each of two kept changes with a key each', async () => {
    const { control, tracker, ran } = await kept([
      ['a', 'A'],
      ['b', 'B'],
    ]);
    control.failing = false;
    await tracker.finish();
    expect(ran).toEqual(['A', 'B']);
  });
});
