// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import {
  createSaveTracker,
  LOST_KEY,
  NOTICE_MS,
  RETRY_MS,
  UNSAVED_KEY,
} from '../save/save-tracker';
import { saveKeys } from '../save/save-keys';
import { createMemoryStorage } from '../testing/memory-storage';

const k = saveKeys.preference;
const stmt = (sql: string): Statement => ({ sql });

/** A client whose transactions fail while `failing` is set; it records what it saved. */
function fakeClient() {
  const saved: string[] = [];
  const control = { failing: false, calls: 0 };
  const client: DbClient = {
    query: () => Promise.resolve([]),
    transaction: (statements) => {
      control.calls += 1;
      if (control.failing) return Promise.reject(new Error('disk full'));
      saved.push(...statements.map((s) => s.sql));
      return Promise.resolve();
    },
    close: () => Promise.resolve(),
  };
  return { client, saved, control };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Save Tracker', () => {
  it('saves a write and reports it saved', async () => {
    const { client, saved } = fakeClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });

    expect(await tracker.write(k('a'), [stmt('A')])).toEqual({ saved: true });
    expect(saved).toEqual(['A']);
    expect(tracker.getState()).toMatchObject({ status: 'idle', unsavedCount: 0 });
  });

  it('is busy while saving', async () => {
    const { client } = fakeClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const seen: string[] = [];
    tracker.subscribe(() => seen.push(tracker.getState().status));

    await tracker.write(k('a'), [stmt('A')]);
    expect(seen).toContain('busy');
    expect(seen.at(-1)).toBe('idle');
  });

  it('keeps only the newest unsaved copy of each change', async () => {
    const { client, saved, control } = fakeClient();
    control.failing = true;
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });

    await tracker.write(k('a'), [stmt('A1')]);
    await tracker.write(k('a'), [stmt('A2')]);
    await tracker.write(k('b'), [stmt('B1')]);
    expect(tracker.getState().unsavedCount).toBe(2);

    control.failing = false;
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(saved).toEqual(['A2', 'B1']);
    expect(tracker.getState()).toMatchObject({ status: 'idle', unsavedCount: 0 });
  });

  it('reports a failed first save as not saved, and retries every 30 seconds', async () => {
    const { client, saved, control } = fakeClient();
    control.failing = true;
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });

    expect(await tracker.write(k('a'), [stmt('A')])).toEqual({ saved: false });
    expect(tracker.getState()).toMatchObject({ status: 'failing', unsavedCount: 1 });

    const callsAfterFirst = control.calls;
    await vi.advanceTimersByTimeAsync(RETRY_MS - 1);
    expect(control.calls).toBe(callsAfterFirst);
    await vi.advanceTimersByTimeAsync(1);
    expect(control.calls).toBe(callsAfterFirst + 1);
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(control.calls).toBe(callsAfterFirst + 2);

    control.failing = false;
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(saved).toEqual(['A']);
    expect(tracker.getState()).toMatchObject({ status: 'idle', unsavedCount: 0 });
  });

  it('raises a failure notice at most once per 30 seconds', async () => {
    const { client, control } = fakeClient();
    control.failing = true;
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const notice = vi.fn();
    tracker.onNotice(notice);

    await tracker.write(k('a'), [stmt('A')]);
    await tracker.write(k('b'), [stmt('B')]);
    expect(notice).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(NOTICE_MS - RETRY_MS + 1);
    expect(notice).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(notice).toHaveBeenCalledTimes(2);
  });

  it('mirrors the unsaved count to storage', async () => {
    const { client, control } = fakeClient();
    control.failing = true;
    const storage = createMemoryStorage();
    const tracker = createSaveTracker({ client, storage });

    await tracker.write(k('a'), [stmt('A')]);
    await tracker.write(k('b'), [stmt('B')]);
    expect(storage.get(UNSAVED_KEY)).toBe('2');

    control.failing = false;
    await tracker.flush();
    expect(storage.get(UNSAVED_KEY)).toBe('0');
  });

  it('reports changes lost from the last session, and Dismiss clears them for good', () => {
    const { client } = fakeClient();
    const storage = createMemoryStorage({ [UNSAVED_KEY]: '3' });
    const tracker = createSaveTracker({ client, storage });

    expect(tracker.getState().lostFromLastSession).toBe(3);
    expect(storage.get(UNSAVED_KEY)).toBe('0');
    expect(storage.get(LOST_KEY)).toBe('3');

    // A reload before dismissing keeps the notice.
    expect(createSaveTracker({ client, storage }).getState().lostFromLastSession).toBe(3);

    tracker.dismissLost();
    expect(tracker.getState().lostFromLastSession).toBe(0);
    expect(storage.get(LOST_KEY)).toBeNull();
    expect(createSaveTracker({ client, storage }).getState().lostFromLastSession).toBe(0);
  });

  it('adds a new session count to a lost count that was never dismissed', () => {
    const { client } = fakeClient();
    const storage = createMemoryStorage({ [UNSAVED_KEY]: '2', [LOST_KEY]: '1' });
    expect(createSaveTracker({ client, storage }).getState().lostFromLastSession).toBe(3);
  });

  it('flush tries once and reports whether everything is saved', async () => {
    const { client, control } = fakeClient();
    control.failing = true;
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    await tracker.write(k('a'), [stmt('A')]);

    expect(await tracker.flush()).toBe(false);
    control.failing = false;
    expect(await tracker.flush()).toBe(true);
  });

  it('stops writing and retrying after stop()', async () => {
    const { client, saved, control } = fakeClient();
    control.failing = true;
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    await tracker.write(k('a'), [stmt('A')]);

    tracker.stop();
    control.failing = false;
    await vi.advanceTimersByTimeAsync(RETRY_MS * 2);
    expect(await tracker.write(k('b'), [stmt('B')])).toEqual({ saved: false, stopped: true });
    expect(saved).toEqual([]);
  });

  it('reports stopped after stop(), keeping the unsaved count', async () => {
    const { client, control } = fakeClient();
    control.failing = true;
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    await tracker.write(k('a'), [stmt('A')]);
    expect(tracker.getState().stopped).toBe(false);

    tracker.stop();

    expect(tracker.getState().stopped).toBe(true);
    expect(tracker.getState().unsavedCount).toBe(1);
  });

  it('writes nothing on flush after stop', async () => {
    const { client, saved, control } = fakeClient();
    control.failing = true;
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    await tracker.write(k('a'), [stmt('A')]);
    control.failing = false;
    const calls = control.calls;

    tracker.stop();
    expect(await tracker.flush()).toBe(false);
    expect(control.calls).toBe(calls);
    expect(saved).toEqual([]);
  });

  it('stops a save that is already running before the next change is written', async () => {
    const saved: string[] = [];
    let release: () => void = () => undefined;
    let first = true;
    const client: DbClient = {
      query: () => Promise.resolve([]),
      transaction: (statements) => {
        const hold = first ? new Promise<void>((resolve) => (release = resolve)) : undefined;
        first = false;
        return (hold ?? Promise.resolve()).then(() => {
          saved.push(...statements.map((s) => s.sql));
        });
      },
      close: () => Promise.resolve(),
    };
    const storage = createMemoryStorage();
    const tracker = createSaveTracker({ client, storage });

    const a = tracker.write(k('a'), [stmt('A')]);
    void tracker.write(k('b'), [stmt('B')]);
    await vi.advanceTimersByTimeAsync(0);
    tracker.stop();
    release();
    await a;
    await vi.advanceTimersByTimeAsync(RETRY_MS * 2);

    expect(saved).toEqual(['A']);
    expect(storage.get(UNSAVED_KEY)).toBe('2');
  });

  it('reset() clears pending writes, retry timers, and unsaved/lost counters', async () => {
    const { client, saved, control } = fakeClient();
    control.failing = true;
    const storage = createMemoryStorage({ [LOST_KEY]: '4' });
    const tracker = createSaveTracker({ client, storage });

    await tracker.write(k('a'), [stmt('A')]);
    expect(tracker.getState()).toMatchObject({
      status: 'failing',
      unsavedCount: 1,
      lostFromLastSession: 4,
      failedSinceIdle: true,
    });
    expect(storage.get(UNSAVED_KEY)).toBe('1');
    expect(storage.get(LOST_KEY)).toBe('4');

    tracker.reset();

    expect(tracker.getState()).toMatchObject({
      status: 'idle',
      unsavedCount: 0,
      lostFromLastSession: 0,
      failedSinceIdle: false,
    });
    expect(storage.get(UNSAVED_KEY)).toBe('0');
    expect(storage.get(LOST_KEY)).toBeNull();

    // Pending retry timer was cancelled so later recovery does not flush cleared writes.
    control.failing = false;
    await vi.advanceTimersByTimeAsync(RETRY_MS * 2);
    expect(saved).toEqual([]);
  });
});
