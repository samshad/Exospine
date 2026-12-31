/** Plan §9 and §6 (QB1): busy waits, the times of a run, and `stop()`. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { addEntry, uploadedIds } from './helpers/sync-data';
import { createWorld, type Device, tick } from './helpers/sync-devices';

const world = createWorld();
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  world.end();
  vi.useRealTimers();
});

const lists = (device: Device) => device.net.sent.filter((one) => one.op === 'list').length;

async function pass(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await tick(60);
}

/**
 * No run before `ms` have passed, then one. `good`: the run is not refused, so it uploads and may
 * list once more after that. No 30 s check may be due in the millisecond in which `ms` end.
 */
async function nextRunAfter(device: Device, ms: number, good = false) {
  const before = lists(device);
  await pass(ms - 100);
  expect(lists(device)).toBe(before);
  await pass(100);
  await device.quiet();
  expect(good ? [before + 1, before + 2] : [before + 1]).toContain(lists(device));
}

describe('§9 busy', () => {
  it('waits 1 s, doubling to 64 s, and then goes on', async () => {
    const a = await world.device();
    for (let turn = 0; turn < 8; turn += 1) world.drive.failNext('list', 'busy');
    await addEntry(a, 'coffee');
    await a.quiet();
    expect(a.status()).toMatchObject({ trouble: 'busy', waiting: 1 });

    // Each of these meets one more planned `busy`; the eighth wait is followed by a good run.
    for (const seconds of [1, 2, 4, 8, 16, 32, 64]) await nextRunAfter(a, seconds * 1000);
    await nextRunAfter(a, 64_000, true);

    expect(await uploadedIds(world.drive, a)).toEqual(['coffee']);
    expect(a.status()).toMatchObject({ trouble: null, waiting: 0 });
  });

  it.each([
    ['what Drive asks for', 120_000, 120_000],
    ['at most one hour', 7_200_000, 3_600_000],
  ])('waits %s', async (_, asked, waited) => {
    const a = await world.device();
    // Both waits are whole multiples of the 30 s check. From here they end half way between two
    // checks; else a check due in the same millisecond can add its own list after the good run.
    await pass(15_000);
    world.drive.failNext('list', 'busy', { retryAfterMs: asked });
    await addEntry(a, 'coffee');
    await a.quiet();

    await nextRunAfter(a, waited, true);

    expect(await uploadedIds(world.drive, a)).toEqual(['coffee']);
  });
});

describe('§9 the times of a run', () => {
  async function runsInFiveMinutes(device: Device) {
    const before = lists(device);
    for (let step = 0; step < 60; step += 1) {
      await vi.advanceTimersByTimeAsync(5000);
      await tick(20);
    }
    await device.quiet();
    return lists(device) - before;
  }

  const shown = (state: DocumentVisibilityState) => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
    document.dispatchEvent(new Event('visibilitychange'));
  };

  it('checks every 30 s while visible, every 5 min while hidden, and when shown again', async () => {
    const a = await world.device();

    const visible = await runsInFiveMinutes(a);
    expect(visible).toBeGreaterThanOrEqual(9);
    expect(visible).toBeLessThanOrEqual(11);

    shown('hidden');
    await a.quiet();
    // Find a hidden run to within a second, then time the next one from it.
    const seen = lists(a);
    for (let second = 0; second < 600 && lists(a) === seen; second += 1) {
      await vi.advanceTimersByTimeAsync(1000);
      await tick(5);
    }
    await a.quiet();
    expect(lists(a)).toBe(seen + 1);
    await pass(298_000);
    expect(lists(a)).toBe(seen + 1);
    await pass(2000);
    await a.quiet();
    expect(lists(a)).toBe(seen + 2);

    const before = lists(a);
    shown('visible');
    await a.quiet();
    expect(lists(a)).toBe(before + 1);
  });
});

describe('§9 offline and back online', () => {
  it('keeps the save waiting, then uploads it when the browser is online again', async () => {
    const a = await world.device();
    a.login.goOffline();
    a.net.setOffline(true);

    await addEntry(a, 'coffee');
    await a.quiet();
    expect(a.status()).toMatchObject({ activity: 'offline', waiting: 1, trouble: null });
    expect(await uploadedIds(world.drive, a)).toEqual([]);

    a.net.setOffline(false);
    a.login.goOnline();
    await a.quiet();
    expect(await uploadedIds(world.drive, a)).toEqual(['coffee']);
    expect(a.status()).toMatchObject({ activity: 'up-to-date', waiting: 0 });
  });
});

describe('§9 after stop()', () => {
  it('writes nothing for an answer that arrives late, and asks nothing more', async () => {
    const a = await world.device();
    const release = world.drive.hold('update');
    await addEntry(a, 'coffee');
    await vi.waitFor(() => {
      expect(a.net.sent.at(-1)?.op).toBe('update');
    });
    const state = () =>
      a.query<{ key: string; value: string }>('SELECT key, value FROM sync_state ORDER BY key');
    const lines = () => a.query('SELECT * FROM sync_changes');
    const before = { state: await state(), lines: await lines(), sent: a.net.sent.length };

    a.database.sync.stop();
    release();
    await tick(200);
    a.database.sync.checkNow();
    await addEntry(a, 'tea');
    await pass(600_000);

    expect(a.net.sent).toHaveLength(before.sent);
    expect((await state()).filter((row) => row.key !== 'seq')).toEqual(
      before.state.filter((row) => row.key !== 'seq'),
    );
    expect(await lines()).toEqual(expect.arrayContaining(before.lines));
    expect(await lines()).toHaveLength(before.lines.length + 1);
  });
});
