// @vitest-environment node
import type { CivilDate, GoalId } from '@/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { type Refusal, RefusedWriteError } from '../client/refused-write-error';
import { saveThroughTracker } from '../hooks/save-write';
import { type SaveKey, saveKeys } from '../save/save-keys';
import {
  createSaveTracker,
  LOST_KEY,
  readCount,
  RETRY_MS,
  UNSAVED_KEY,
} from '../save/save-tracker';
import { createMemoryStorage } from '../testing/memory-storage';

const k = saveKeys.preference;
const change = (sql: string): Statement[] => [{ sql }];
const REFUSED: Refusal = {
  code: 'account-gone',
  item: { type: 'loan', name: 'Car' },
  others: 2,
};

type Answer = 'saved' | 'failed' | 'refused';

/** A tracker whose every try waits until the test answers it. */
function setup() {
  const tries: { sql: string | undefined; answer: (how: Answer) => Promise<void> }[] = [];
  const client: DbClient = {
    query: () => Promise.resolve([]),
    transaction: (statements) =>
      new Promise<void>((resolve, reject) => {
        tries.push({
          sql: statements[0]?.sql,
          answer: async (how) => {
            if (how === 'saved') resolve();
            else
              reject(how === 'refused' ? new RefusedWriteError(REFUSED) : new Error('disk full'));
            await vi.advanceTimersByTimeAsync(0);
          },
        });
      }),
    close: () => Promise.resolve(),
  };
  const storage = createMemoryStorage();
  const tracker = createSaveTracker({ client, storage });
  const heard = vi.fn();
  const notice = vi.fn();
  tracker.onRefused(heard);
  tracker.onNotice(notice);
  return {
    storage,
    tracker,
    heard,
    notice,
    sent: () => tries.map((one) => one.sql),
    /** Answers the newest try. */
    answer: async (how: Answer) => {
      await vi.advanceTimersByTimeAsync(0);
      await tries.at(-1)?.answer(how);
    },
    /** What the next start of the app says was lost. */
    lostAtNextStart: () => createSaveTracker({ client, storage }).getState().lostFromLastSession,
  };
}

/** A change that storage failed once, so its press is over and the tracker keeps it. */
async function kept(statements = change('A')) {
  const app = setup();
  const written = app.tracker.write(k('a'), statements);
  await app.answer('failed');
  expect(await written).toEqual({ saved: false });
  return app;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a refused change', () => {
  it('is told to its press, and never tried again', async () => {
    const app = setup();
    const written = app.tracker.write(k('a'), change('A'));
    await app.answer('refused');

    expect(await written).toEqual({ saved: false, refused: REFUSED });
    expect(app.heard).not.toHaveBeenCalled();
    expect(app.notice).not.toHaveBeenCalled();
    expect(app.tracker.getState()).toMatchObject({
      status: 'idle',
      unsavedCount: 0,
      failedSinceIdle: false,
    });
    await vi.advanceTimersByTimeAsync(RETRY_MS * 3);
    expect(app.sent()).toEqual(['A']);
    expect(app.lostAtNextStart()).toBe(0);
  });

  it('rejects the write of a hook with the whole refusal', async () => {
    const app = setup();
    const error = saveThroughTracker(app.tracker, k('a'), change('A')).catch((e: unknown) => e);
    await app.answer('refused');
    expect(await error).toBeInstanceOf(RefusedWriteError);
    expect(await error).toMatchObject({ refused: REFUSED });
  });

  it('that was kept is told once through onRefused, and what follows a save does not run', async () => {
    const statements = change('A');
    const app = await kept(statements);
    const late = vi.fn(() => Promise.resolve());
    const settled = app.tracker.settled(k('a'), statements, late);
    app.notice.mockClear();

    await vi.advanceTimersByTimeAsync(RETRY_MS);
    await app.answer('refused');

    expect(await settled).toBe(false);
    expect(await app.tracker.settled(k('a'), statements, late)).toBe(false);
    expect(late).not.toHaveBeenCalled();
    expect(app.heard.mock.calls).toEqual([[{ key: k('a'), refusal: REFUSED }]]);
    expect(app.notice).not.toHaveBeenCalled();
    expect(app.tracker.getState()).toMatchObject({ status: 'idle', unsavedCount: 0 });
    await vi.advanceTimersByTimeAsync(RETRY_MS * 3);
    expect(app.sent()).toEqual(['A', 'A']);
    expect(app.lostAtNextStart()).toBe(0);
  });

  it('between two good ones stops neither of them', async () => {
    const app = setup();
    const written = ['A', 'B', 'C'].map((sql) => app.tracker.write(k(sql), change(sql)));
    await app.answer('saved');
    await app.answer('refused');
    await app.answer('saved');

    expect(await Promise.all(written)).toEqual([
      { saved: true },
      { saved: false, refused: REFUSED },
      { saved: true },
    ]);
    expect(app.sent()).toEqual(['A', 'B', 'C']);
    expect(app.tracker.getState()).toMatchObject({ status: 'idle', unsavedCount: 0 });
  });

  it('in a retry of several, with a press open on another, is told once and only through onRefused', async () => {
    const app = setup();
    const first = ['A', 'B', 'C'].map((sql) => app.tracker.write(k(sql), change(sql)));
    for (let i = 0; i < 3; i += 1) await app.answer('failed');
    expect(await Promise.all(first)).toEqual([1, 2, 3].map(() => ({ saved: false })));

    await vi.advanceTimersByTimeAsync(RETRY_MS);
    const pressed = app.tracker.write(k('D'), change('D'));
    await app.answer('saved');
    await app.answer('refused');
    expect(app.tracker.getState().unsavedCount).toBe(2);
    await app.answer('failed');
    await app.answer('saved');
    expect(await pressed).toEqual({ saved: true });
    expect(app.heard.mock.calls).toEqual([[{ key: k('B'), refusal: REFUSED }]]);
    expect(app.tracker.getState()).toMatchObject({ status: 'failing', unsavedCount: 1 });

    await vi.advanceTimersByTimeAsync(RETRY_MS);
    await app.answer('saved');
    expect(app.sent()).toEqual(['A', 'B', 'C', 'A', 'B', 'C', 'D', 'C']);
    expect(app.tracker.getState()).toMatchObject({ status: 'idle', unsavedCount: 0 });
    expect(app.lostAtNextStart()).toBe(0);
  });

  it('gives way to a newer copy that arrived meanwhile, and nobody is told', async () => {
    const app = setup();
    const older = app.tracker.write(k('a'), change('old'));
    await vi.advanceTimersByTimeAsync(0);
    const newer = app.tracker.write(k('a'), change('new'));
    await app.answer('refused');
    expect(app.sent()).toEqual(['old', 'new']);
    await app.answer('saved');

    expect(await older).toEqual({ saved: true });
    expect(await newer).toEqual({ saved: true });
    expect(app.heard).not.toHaveBeenCalled();
  });

  it('counts as saved again when the same copy is written again and saves', async () => {
    const app = setup();
    const statements = change('A');
    const first = app.tracker.write(k('a'), statements);
    await app.answer('refused');
    await first;
    const second = app.tracker.write(k('a'), statements);
    await app.answer('saved');
    expect(await second).toEqual({ saved: true });
    expect(await app.tracker.settled(k('a'), statements)).toBe(true);
  });
});

describe('a change told of through onRefused', () => {
  /** Kept, then refused by the retry; `stored` hears `onStoredLater`. */
  async function toldOf(key: SaveKey = k('a')) {
    const app = setup();
    const stored = vi.fn();
    app.tracker.onStoredLater(stored);
    const written = app.tracker.write(key, change('A'));
    await app.answer('failed');
    await written;
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    await app.answer('refused');
    expect(app.heard.mock.calls).toEqual([[{ key, refusal: REFUSED }]]);
    return { ...app, stored };
  }

  it('and stored later is told once, with its key', async () => {
    const app = await toldOf();
    for (const sql of ['again', 'once more']) {
      const written = app.tracker.write(k('a'), change(sql));
      await app.answer('saved');
      expect(await written).toEqual({ saved: true });
    }
    expect(app.stored.mock.calls).toEqual([[k('a')]]);
  });

  it('is not told while the later write waits or is refused, only once it is stored', async () => {
    const app = await toldOf();
    const refused = app.tracker.write(k('a'), change('refused'));
    await app.answer('refused');
    await refused;
    const waits = app.tracker.write(k('a'), change('waits'));
    await app.answer('failed');
    await waits;
    expect(app.stored).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    await app.answer('saved');
    expect(app.stored.mock.calls).toEqual([[k('a')]]);
  });

  it('is not told when another key is stored, nor after reset()', async () => {
    const app = await toldOf();
    const other = app.tracker.write(k('b'), change('B'));
    await app.answer('saved');
    await other;
    app.tracker.reset();
    const same = app.tracker.write(k('a'), change('A'));
    await app.answer('saved');
    await same;
    expect(app.stored).not.toHaveBeenCalled();
  });

  it.each([
    saveKeys.csvImport,
    saveKeys.goalContribution('g' as GoalId),
    saveKeys.autoPay('2026-12-12' as CivilDate),
  ])('is not told under %s, which unrelated changes share', async (key) => {
    const app = await toldOf(key);
    const other = app.tracker.write(key, change('B'));
    await app.answer('saved');
    await other;
    expect(app.stored).not.toHaveBeenCalled();
  });
});

describe('a change refused while this tab hands over', () => {
  it('in finish() is told by the next start, once, and not here', async () => {
    const app = await kept();
    const finished = app.tracker.finish();
    await app.answer('refused');
    await finished;
    expect(readCount(app.storage, LOST_KEY)).toBe(1);
    expect(readCount(app.storage, UNSAVED_KEY)).toBe(0);
    app.tracker.stop();
    expect(app.heard).not.toHaveBeenCalled();
    expect(app.lostAtNextStart()).toBe(1);
  });

  it('after stop() is told by the next start, once, and not here', async () => {
    const app = await kept();
    const finished = app.tracker.finish();
    await vi.advanceTimersByTimeAsync(0);
    app.tracker.stop();
    await app.answer('refused');
    await finished;
    expect(app.heard).not.toHaveBeenCalled();
    expect(app.lostAtNextStart()).toBe(1);
  });

  it('is counted once when it was written instead of a change known not to be written', async () => {
    const app = setup();
    const step = app.tracker.after(async (own) => {
      own.notWritten();
      await own.wait(RETRY_MS);
      await app.tracker.write(k('a'), change('A'), own);
    });
    const finished = app.tracker.finish();
    await app.answer('refused');
    await Promise.all([step, finished]);
    app.tracker.stop();
    expect(app.lostAtNextStart()).toBe(1);
  });
});
