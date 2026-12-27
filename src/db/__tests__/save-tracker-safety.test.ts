// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { saveKeys } from '../save/save-keys';
import {
  createSaveTracker,
  LOST_KEY,
  NOTICE_MS,
  RETRY_MS,
  UNSAVED_KEY,
} from '../save/save-tracker';
import { createMemoryStorage } from '../testing/memory-storage';

const k = saveKeys.preference;
const stmt = (sql: string): Statement => ({ sql });

/** A client whose transactions stay pending until the test settles them. */
function hangingClient() {
  const attempts: { sql: string[]; settle: (ok: boolean) => void }[] = [];
  const client: DbClient = {
    query: () => Promise.resolve([]),
    transaction: (statements) =>
      new Promise<void>((resolve, reject) => {
        attempts.push({
          sql: statements.map((s) => s.sql),
          settle: (ok) => {
            if (ok) resolve();
            else reject(new Error('disk full'));
          },
        });
      }),
    close: () => Promise.resolve(),
  };
  return { client, attempts };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a save that never answers', () => {
  it('shows as failing after 30 seconds, with a notice, and is not sent again meanwhile', async () => {
    const { client, attempts } = hangingClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const notice = vi.fn();
    tracker.onNotice(notice);

    void tracker.write(k('a'), [stmt('A')]);
    await vi.advanceTimersByTimeAsync(RETRY_MS - 1);
    expect(tracker.getState()).toMatchObject({ status: 'busy', failedSinceIdle: false });
    expect(notice).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(tracker.getState()).toMatchObject({
      status: 'failing',
      unsavedCount: 1,
      failedSinceIdle: true,
    });
    expect(notice).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(RETRY_MS * 3);
    expect(attempts).toHaveLength(1);
  });

  it('drains normally when the hung attempt finally succeeds', async () => {
    const { client, attempts } = hangingClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const written = tracker.write(k('a'), [stmt('A')]);
    await vi.advanceTimersByTimeAsync(RETRY_MS);

    attempts[0]?.settle(true);
    expect(await written).toEqual({ saved: true });
    expect(tracker.getState()).toMatchObject({
      status: 'idle',
      unsavedCount: 0,
      failedSinceIdle: false,
    });
  });

  it('schedules the usual retry when the hung attempt finally fails', async () => {
    const { client, attempts } = hangingClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const written = tracker.write(k('a'), [stmt('A')]);
    await vi.advanceTimersByTimeAsync(RETRY_MS);

    attempts[0]?.settle(false);
    expect(await written).toEqual({ saved: false });
    expect(attempts).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(attempts).toHaveLength(2);
    attempts[1]?.settle(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(tracker.getState()).toMatchObject({ status: 'idle', failedSinceIdle: false });
  });

  it('keeps notices to one per 30 seconds', async () => {
    const { client, attempts } = hangingClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const notice = vi.fn();
    tracker.onNotice(notice);
    void tracker.write(k('a'), [stmt('A')]);
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    attempts[0]?.settle(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(notice).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(NOTICE_MS);
    expect(notice.mock.calls.length).toBeLessThanOrEqual(2);
  });
});

describe('failedSinceIdle', () => {
  it('stays false on a normal save and is set only when a save really fails', async () => {
    const { client, attempts } = hangingClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const written = tracker.write(k('a'), [stmt('A')]);
    await vi.advanceTimersByTimeAsync(0);
    expect(tracker.getState().failedSinceIdle).toBe(false);
    attempts[0]?.settle(false);
    await written;
    expect(tracker.getState().failedSinceIdle).toBe(true);
  });
});

describe('a write after this tab stopped', () => {
  it('is rejected as stopped, never counted unsaved, and added to the lost count', async () => {
    const { client } = hangingClient();
    const storage = createMemoryStorage();
    const tracker = createSaveTracker({ client, storage });
    tracker.stop();

    expect(await tracker.write(k('a'), [stmt('A')])).toEqual({ saved: false, stopped: true });
    expect(await tracker.write(k('b'), [stmt('B')])).toEqual({ saved: false, stopped: true });

    expect(storage.get(LOST_KEY)).toBe('2');
    expect(tracker.getState().unsavedCount).toBe(0);
  });

  it('shows up live in the tab that now owns the data', async () => {
    const { client } = hangingClient();
    const storage = createMemoryStorage({ [UNSAVED_KEY]: '1' });
    const old = createSaveTracker({ client, storage });
    old.stop();
    const next = createSaveTracker({ client, storage: storage.otherTab() });
    const seen = vi.fn();
    next.subscribe(seen);
    expect(next.getState().lostFromLastSession).toBe(1);

    await old.write(k('a'), [stmt('A')]);

    expect(next.getState().lostFromLastSession).toBe(2);
    expect(seen).toHaveBeenCalled();
  });

  it('follows Dismiss done in the same tab', () => {
    const { client } = hangingClient();
    const storage = createMemoryStorage({ [UNSAVED_KEY]: '2' });
    const tracker = createSaveTracker({ client, storage });
    tracker.dismissLost();
    expect(tracker.getState().lostFromLastSession).toBe(0);
  });
});

describe('a stopped tracker and local storage', () => {
  it('never writes the unsaved count once stopped, even when a save settles later', async () => {
    const { client, attempts } = hangingClient();
    const storage = createMemoryStorage();
    const tracker = createSaveTracker({ client, storage });
    const written = tracker.write(k('a'), [stmt('A')]);
    await vi.advanceTimersByTimeAsync(0);
    tracker.stop();
    // The tab that now owns the data has reset the count.
    storage.otherTab().set(UNSAVED_KEY, '0');

    attempts[0]?.settle(true);
    await written;
    await vi.advanceTimersByTimeAsync(RETRY_MS * 2);

    expect(storage.get(UNSAVED_KEY)).toBe('0');
  });
});
