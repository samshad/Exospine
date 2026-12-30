/** Plan §10, "Save waiting in the Save Tracker", for the take-over that Sync starts by itself. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MinorUnits } from '@/domain';

import { entryStatement } from './helpers/sync-data';
import { createWorld, type Device, tick } from './helpers/sync-devices';
import {
  amountsOf,
  copiesSince,
  copyAmounts,
  copyIds,
  standingOf,
  TAKING_OVER,
} from './helpers/sync-actions';

const world = createWorld();
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  world.end();
  vi.useRealTimers();
});

const lists = (device: Device) => device.net.sent.filter((one) => one.op === 'list').length;

/** Sync's own 30 s runs of a visible page (plan §9), one after the other. */
async function ownRuns(device: Device, count: number) {
  for (let run = 0; run < count; run += 1) {
    await vi.advanceTimersByTimeAsync(30_000);
    await tick(60);
    await device.quiet();
  }
}

/** Cannot be stored until the table `unblocked` exists. */
const stuck = [
  entryStatement('receipt', 1000, { amount: 4500 as MinorUnits }),
  { sql: 'INSERT INTO unblocked VALUES (1)' },
];

describe('§10 a save that cannot be stored, and the runs that would take over', () => {
  it('makes no take-over copy until the save is stored, and then exactly one', async () => {
    const { b } = await TAKING_OVER.setUp(world);
    const old = copyIds(world);
    const takeOvers = () =>
      copiesSince(world, old)
        .filter((file) => file.properties.reason === 'take-over')
        .map((file) => copyAmounts(file.text));
    expect((await b.save('entry:receipt', stuck)).saved).toBe(false);
    const before = await standingOf(world, b);
    const listed = lists(b);

    await ownRuns(b, 4);

    expect(lists(b) - listed).toBeGreaterThanOrEqual(3);
    expect.soft(takeOvers(), 'copies while the save waits').toEqual([]);
    expect({ ...(await standingOf(world, b)), copies: before.copies }).toEqual(before);
    expect(b.database.tracker.waiting('entry:receipt')).toBeDefined();

    await b.save('entry:unblock', [{ sql: 'CREATE TABLE unblocked (x)' }]);
    await ownRuns(b, 3);

    expect(b.database.tracker.waiting('entry:receipt')).toBeUndefined();
    expect(await amountsOf(b)).toEqual({ old: 1100 });
    expect(takeOvers(), 'copies after the take-over').toEqual([
      { later: 1200, mine: 1300, old: 1100, receipt: 4500 },
    ]);
  });
});
