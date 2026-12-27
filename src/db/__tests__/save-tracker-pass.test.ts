// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { saveKeys } from '../save/save-keys';
import { createSaveTracker, RETRY_MS } from '../save/save-tracker';
import { createMemoryStorage } from '../testing/memory-storage';

const k = saveKeys.preference;
const stmt = (sql: string): Statement => ({ sql });

/** A client that fails only the SQL listed in `control.failing`; it records every try and save. */
function fakeClient() {
  const saved: string[] = [];
  const tried: string[] = [];
  const control = { failing: new Set<string>(), onTry: (_sql: string): void => undefined };
  const client: DbClient = {
    query: () => Promise.resolve([]),
    transaction: (statements) => {
      const sql = statements.map((s) => s.sql).join(';');
      tried.push(sql);
      control.onTry(sql);
      if (control.failing.has(sql)) return Promise.reject(new Error('disk full'));
      saved.push(sql);
      return Promise.resolve();
    },
    close: () => Promise.resolve(),
  };
  return { client, saved, tried, control };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Save Tracker pass', () => {
  it('saves a later change when an earlier change keeps failing', async () => {
    const { client, saved, control } = fakeClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    control.failing.add('A');

    await tracker.write(k('a'), [stmt('A')]);
    expect(await tracker.write(k('b'), [stmt('B')])).toEqual({ saved: true });
    expect(saved).toEqual(['B']);
    expect(tracker.getState().unsavedCount).toBe(1);
  });

  it('tries every pending change once per pass, in the order written', async () => {
    const { client, tried, control } = fakeClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    control.failing = new Set(['A', 'B', 'C']);

    await tracker.write(k('a'), [stmt('A')]);
    await tracker.write(k('b'), [stmt('B')]);
    await tracker.write(k('c'), [stmt('C')]);
    tried.length = 0;

    expect(await tracker.flush()).toBe(false);
    expect(tried).toEqual(['A', 'B', 'C']);
  });

  it('reports something unsaved while any change still fails, and keeps it pending', async () => {
    const { client, control } = fakeClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    control.failing.add('B');

    await tracker.write(k('a'), [stmt('A')]);
    expect(await tracker.write(k('b'), [stmt('B')])).toEqual({ saved: false });
    await tracker.write(k('c'), [stmt('C')]);

    expect(tracker.getState()).toMatchObject({ status: 'failing', unsavedCount: 1 });
    expect(await tracker.flush()).toBe(false);
    expect(tracker.getState()).toMatchObject({ status: 'failing', unsavedCount: 1 });
  });

  it('retries the failed change on the 30-second timer and goes idle once it saves', async () => {
    const { client, saved, control } = fakeClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    control.failing.add('A');

    await tracker.write(k('a'), [stmt('A')]);
    await tracker.write(k('b'), [stmt('B')]);
    control.failing.clear();
    await vi.advanceTimersByTimeAsync(RETRY_MS);

    expect(saved).toEqual(['B', 'A']);
    expect(tracker.getState()).toMatchObject({ status: 'idle', unsavedCount: 0 });
  });

  it('tries a newer copy written during the pass in the same pass', async () => {
    const { client, saved, tried, control } = fakeClient();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    control.failing.add('A1');
    await tracker.write(k('a'), [stmt('A1')]);
    tried.length = 0;

    const written: Promise<unknown>[] = [];
    control.onTry = (sql) => {
      if (sql === 'A1' && written.length === 0) written.push(tracker.write(k('a'), [stmt('A2')]));
    };
    await tracker.flush();
    await Promise.all(written);

    expect(tried).toEqual(['A1', 'A2']);
    expect(saved).toEqual(['A2']);
    expect(tracker.getState()).toMatchObject({ status: 'idle', unsavedCount: 0 });
  });
});
