/** An Undo of deleted Loan rows whose check keeps failing, or whose Loan keeps changing under it. */
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { failReads } from '../testing/fail-reads';
import { paid } from './undo-loan-setup';
import { deleted } from './undo-loan-waits-setup';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** The plan reads the group with it, and so does the check after the write. */
const GROUP_READ = 'WHERE group_id = ?';
const BUMP = { sql: 'UPDATE loans SET updated_at = updated_at + 1' };
const NOT_WRITTEN = { kind: 'failed', error: { message: 'The Undo was not written.' } };

/** One deleted payment that always fits; the Loan changes ahead of the first `held` writes, which holds them back. */
async function open(held: number) {
  const setup = await deleted({ a: [paid('a', 40000)] });
  const change = () =>
    setup.beforeEachWrite(async (nth) => {
      if (nth <= held) await setup.meanwhile(BUMP);
    });
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  /** Presses Undo and gives what it came to. */
  const press = async () => {
    let outcome: unknown;
    await act(async () => {
      const pressed = setup.app.hooks.current.undo
        .mutateAsync('a')
        .catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(2000);
      outcome = await pressed;
    });
    return outcome;
  };
  return { ...setup, change, pass, press };
}

describe('the check fails three times', () => {
  it.each([
    ['written', 0, []],
    ['held back', 1, ['a']],
  ])('after a press that was %s: says so, and writes nothing more', async (_, held, bin) => {
    const { app, change, pass, press } = await open(held);
    const writes = change();
    failReads(app.storage, GROUP_READ, 3, 1);
    expect(await press()).toBeInstanceOf(UncheckedSaveError);
    await pass(60_000);
    expect(writes()).toBe(1);
    expect(await app.bin()).toEqual(bin);
    expect(app.late).toEqual([]);
  });

  it.each([
    ['written: told once, then quiet', 0, 0, [], []],
    ['held back: told once, then that it failed', 1, 0, ['a'], [NOT_WRITTEN]],
    ['held back, and the next plan cannot be read', 1, 1, ['a'], [NOT_WRITTEN]],
  ])('after a kept Undo that was %s', async (_, held, readBefore, bin, then) => {
    const { app, change, keep, pass } = await open(held);
    await keep('a');
    const writes = change();
    failReads(app.storage, GROUP_READ, 3, readBefore);
    await act(() => app.tracker.flush());
    await pass(2000);
    expect(app.late).toEqual([{ kind: 'unchecked' }]);
    await pass(60_000);
    expect(app.late).toMatchObject([{ kind: 'unchecked' }, ...then]);
    expect(app.late).toHaveLength(1 + then.length);
    expect(writes()).toBe(1);
    expect(await app.bin()).toEqual(bin);
  });
});

describe('the Loan changes ahead of every write', () => {
  it('a press gives up after five', async () => {
    const { app, change, press } = await open(Infinity);
    const writes = change();
    expect(await press()).toMatchObject(NOT_WRITTEN.error);
    expect(writes()).toBe(5);
    expect(await app.bin()).toEqual(['a']);
    expect(app.late).toEqual([]);
  });

  it.each([
    ['gives up after five and says so once', Infinity, ['a'], [NOT_WRITTEN]],
    ['is written by the fifth', 4, [], []],
  ])('a kept Undo %s', async (_, held, bin, late) => {
    const { app, change, keep, flush } = await open(held);
    await keep('a');
    const writes = change();
    await flush();
    expect(writes()).toBe(5);
    expect(await app.bin()).toEqual(bin);
    expect(app.late).toHaveLength(late.length);
    expect(app.late).toMatchObject(late);
  });
});
