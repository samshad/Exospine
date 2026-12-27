// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { AnswerLostError, StorageError } from '../client/storage-error';
import { createWorkerClient } from '../client/worker-client';
import { saveThroughTracker } from '../hooks/save-write';
import { saveKeys } from '../save/save-keys';
import { createSaveTracker, NOTICE_MS, RETRY_MS, UNSAVED_KEY } from '../save/save-tracker';
import { clearDeviceStatements, clearThisDevice } from '../snapshot/clear-device';
import { createMemoryStorage } from '../testing/memory-storage';

const batch = (name: string): Statement[] => [{ sql: name }];
const waiting = saveKeys.preference('waiting');
const later = saveKeys.preference('later');
const PRESSES = [
  { name: 'a Restore', key: saveKeys.backupRestore },
  { name: 'Clear this Device', key: saveKeys.deviceClear },
];

/** Batches named in `failing` are turned down; a held one answers when the test says. */
function setup() {
  const failing = new Set<string>();
  const held = new Map<string, Promise<void>>();
  const sent: string[] = [];
  const stored: string[] = [];
  const client: DbClient = {
    query: () => Promise.resolve([]),
    async transaction(statements) {
      const name = statements[0]?.sql ?? '';
      sent.push(name);
      await held.get(name);
      if (failing.has(name)) throw new Error('disk full');
      stored.push(name);
    },
    close: () => Promise.resolve(),
  };
  const storage = createMemoryStorage();
  const tracker = createSaveTracker({ client, storage });
  const notices = vi.fn();
  tracker.onNotice(notices);
  const statuses: string[] = [];
  tracker.subscribe(() => statuses.push(tracker.getState().status));
  const hold = (name: string) => {
    let answer: () => void = () => undefined;
    held.set(name, new Promise<void>((resolve) => (answer = resolve)));
    return () => {
      held.delete(name);
      answer();
    };
  };
  return { tracker, storage, failing, hold, sent, stored, notices, statuses };
}

/** Lets the pass in progress reach its next call. */
const settle = () => vi.advanceTimersByTimeAsync(0);
const dropped = { saved: false, dropped: { error: expect.any(Error) as Error } };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each(PRESSES)('$name, tried once (#688)', ({ key }) => {
  it('is dropped when storage turns it down: no retry timer, no notice, nothing to count', async () => {
    const { tracker, storage, failing, sent, notices } = setup();
    failing.add('P');

    expect(await tracker.write(key, batch('P'))).toEqual(dropped);

    expect(vi.getTimerCount()).toBe(0);
    expect(tracker.getState()).toMatchObject({
      status: 'idle',
      unsavedCount: 0,
      failedSinceIdle: false,
    });
    expect(storage.get(UNSAVED_KEY)).toBe('0');
    await vi.advanceTimersByTimeAsync(RETRY_MS * 2);
    expect(sent).toEqual(['P']);
    expect(notices).not.toHaveBeenCalled();
  });

  it('raises no notice while it is slow, and is sent once', async () => {
    const { tracker, hold, sent, notices, statuses } = setup();
    const answer = hold('P');
    const press = tracker.write(key, batch('P'));
    await vi.advanceTimersByTimeAsync(NOTICE_MS * 3);

    expect(tracker.getState()).toMatchObject({ status: 'busy', unsavedCount: 1 });
    answer();

    expect(await press).toEqual({ saved: true });
    expect(sent).toEqual(['P']);
    expect(notices).not.toHaveBeenCalled();
    expect(statuses).not.toContain('failing');
  });

  it('gives a waiter on the dropped copy false, during the try and after it', async () => {
    const { tracker, failing, hold } = setup();
    failing.add('P');
    const answer = hold('P');
    const statements = batch('P');
    const press = tracker.write(key, statements);
    await settle();
    const during = tracker.settled(key, statements);
    answer();
    await press;

    await expect(during).resolves.toBe(false);
    await expect(tracker.settled(key, statements)).resolves.toBe(false);
  });

  it('saves at a second press', async () => {
    const { tracker, failing, stored } = setup();
    failing.add('P');
    await tracker.write(key, batch('P'));
    failing.clear();

    expect(await tracker.write(key, batch('P'))).toEqual({ saved: true });
    expect(stored).toEqual(['P']);
  });

  it('is not reported as saved when a second press replaced it before its try', async () => {
    const { tracker, hold, sent } = setup();
    const answer = hold('W');
    const change = tracker.write(waiting, batch('W'));
    const first = tracker.write(key, batch('P1'));
    const second = tracker.write(key, batch('P2'));
    answer();

    expect(await first).toEqual(dropped);
    expect(await second).toEqual({ saved: true });
    await change;
    expect(sent).toEqual(['W', 'P2']);
  });

  it('is finished before a handover stops the tab', async () => {
    const { tracker, failing, hold, sent } = setup();
    failing.add('P');
    const answer = hold('P');
    const press = tracker.write(key, batch('P'));
    await settle();
    let handedOver = false;
    const finish = tracker.finish().then(() => (handedOver = true));
    await settle();
    expect(handedOver).toBe(false);

    answer();
    await finish;
    tracker.stop();

    expect(await press).toEqual(dropped);
    expect(sent).toEqual(['P']);
  });

  it('is not kept when the tab stops before storage turns it down', async () => {
    const { tracker, failing, hold } = setup();
    failing.add('P');
    const answer = hold('P');
    const press = tracker.write(key, batch('P'));
    await settle();
    tracker.stop();
    answer();

    expect(await press).toEqual(dropped);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('changes that wait beside a Clear (#688)', () => {
  /** One change that storage turned down, so it waits. */
  async function withWaiting() {
    const opened = setup();
    opened.failing.add('W');
    const statements = batch('W');
    expect(await opened.tracker.write(waiting, statements)).toEqual({ saved: false });
    const settled = opened.tracker.settled(waiting, statements);
    opened.statuses.length = 0;
    opened.notices.mockClear();
    return { ...opened, statements, settled };
  }

  it('stay and are retried when the Clear fails', async () => {
    const { tracker, failing, stored } = await withWaiting();
    failing.add('C');

    expect(await tracker.write(saveKeys.deviceClear, batch('C'))).toEqual(dropped);
    expect(tracker.getState()).toMatchObject({ status: 'failing', unsavedCount: 1 });

    failing.clear();
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(stored).toEqual(['W']);
  });

  it('are dropped when the Clear is stored, with no notice and false for their waiters', async () => {
    const { tracker, stored, statements, settled, notices, statuses } = await withWaiting();

    expect(await tracker.write(saveKeys.deviceClear, batch('C'))).toEqual({ saved: true });

    await expect(settled).resolves.toBe(false);
    await expect(tracker.settled(waiting, statements)).resolves.toBe(false);
    expect(tracker.getState()).toMatchObject({ status: 'idle', unsavedCount: 0 });
    // The first is the old status, still there as the Clear is written.
    expect(statuses.slice(1)).not.toContain('failing');
    expect(notices).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(RETRY_MS * 2);
    expect(stored).toEqual(['C']);
  });

  it('keep a newer copy that is made while the Clear runs', async () => {
    const { tracker, failing, hold, stored } = await withWaiting();
    const answer = hold('C');
    const clear = tracker.write(saveKeys.deviceClear, batch('C'));
    await settle();
    const newer = tracker.write(waiting, batch('W2'));
    answer();

    expect(await clear).toEqual({ saved: true });
    failing.clear();
    await newer;
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(stored).toEqual(['C', 'W2']);
  });

  it('stay when a Restore is stored, and land later', async () => {
    const { tracker, failing, stored, settled } = await withWaiting();

    expect(await tracker.write(saveKeys.backupRestore, batch('R'))).toEqual({ saved: true });
    expect(tracker.getState()).toMatchObject({ status: 'failing', unsavedCount: 1 });

    failing.clear();
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(stored).toEqual(['R', 'W']);
    await expect(settled).resolves.toBe(true);
  });
});

describe('a change made while the press runs (#688)', () => {
  it.each(PRESSES)('stays and lands later when $name fails', async ({ key }) => {
    const { tracker, failing, hold, stored } = setup();
    failing.add('P').add('L');
    const answer = hold('P');
    const press = tracker.write(key, batch('P'));
    await settle();
    const change = tracker.write(later, batch('L'));
    answer();

    expect(await press).toEqual(dropped);
    expect(await change).toEqual({ saved: false });
    failing.clear();
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(stored).toEqual(['L']);
  });

  it('lands after a stored Restore', async () => {
    const { tracker, hold, stored } = setup();
    const answer = hold('R');
    const press = tracker.write(saveKeys.backupRestore, batch('R'));
    await settle();
    const change = tracker.write(later, batch('L'));
    answer();

    expect(await press).toEqual({ saved: true });
    expect(await change).toEqual({ saved: true });
    expect(stored).toEqual(['R', 'L']);
  });

  it('is kept by clearThisDevice when its own save fails after the Clear', async () => {
    const { tracker, storage, failing, hold, stored } = setup();
    failing.add('L');
    const answer = hold(clearDeviceStatements()[0]?.sql ?? '');
    const press = clearThisDevice(tracker);
    await settle();
    expect(tracker.getState().unsavedCount).toBe(1);
    const change = tracker.write(later, batch('L'));
    answer();

    await press;
    await change;
    expect(tracker.getState()).toMatchObject({ status: 'failing', unsavedCount: 1 });
    expect(storage.get(UNSAVED_KEY)).toBe('1');
    failing.clear();
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(stored).toHaveLength(2);
    expect(stored[1]).toBe('L');
  });
});

describe('the answer of a press is lost (#688)', () => {
  function startWorker() {
    const listeners = new Map<string, (event: unknown) => void>();
    const posted: unknown[] = [];
    vi.stubGlobal(
      'Worker',
      class {
        addEventListener = (type: string, listener: (event: unknown) => void) =>
          listeners.set(type, listener);
        postMessage = (message: unknown) => posted.push(message);
        terminate = () => undefined;
      },
    );
    const client = createWorkerClient();
    listeners.get('message')?.({ data: { kind: 'boot', ok: true } });
    const crash = () => listeners.get('error')?.({ message: 'worker crashed' });
    return { client, posted, crash };
  }

  it('rejects the open press with AnswerLostError, and a later one as not sent', async () => {
    const { client, posted, crash } = startWorker();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const press = saveThroughTracker(tracker, saveKeys.backupRestore, batch('R'));
    const lost = expect(press).rejects.toBeInstanceOf(AnswerLostError);
    await settle();
    expect(posted).toHaveLength(1);

    crash();

    await lost;
    expect(tracker.getState().unsavedCount).toBe(0);
    const next = saveThroughTracker(tracker, saveKeys.backupRestore, batch('R'));
    await expect(next).rejects.toBeInstanceOf(StorageError);
    await expect(next).rejects.not.toBeInstanceOf(AnswerLostError);
    expect(posted).toHaveLength(1);
  });
});
