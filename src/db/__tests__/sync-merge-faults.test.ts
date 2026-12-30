/** Plan §5, money-write cases of a merge, on the second of two Devices. */
import { afterEach, describe, expect, it } from 'vitest';

import {
  apart,
  deleteEntry,
  editEntry,
  entries,
  entryStatement,
  holdings,
  markers,
} from './helpers/sync-data';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** A has edited `rent` and deleted `food`; B has not looked at Drive since. */
async function waitingForB() {
  const a = await world.device({ seed: [entryStatement('rent'), entryStatement('food')] });
  const b = await world.device();
  await apart([a], async () => {
    await editEntry(a, 'rent', { amount: 150_000 }, 5000);
    await deleteEntry(a, 'food', 6000);
  });
  return [a, b] as const;
}

const merged = [{ id: 'rent', title: 'rent', amount: 150_000 }];
const untouched = [
  { id: 'food', title: 'food', amount: 1200 },
  { id: 'rent', title: 'rent', amount: 1200 },
];
const foodMarker = [{ table_name: 'entries', row_id: 'food', deleted_at: 6000 }];

describe('§5 a merge that does not get stored', () => {
  it('storage refuses: nothing is stored, and the next check merges it all', async () => {
    const [a, b] = await waitingForB();
    b.disk.failWrite({ matching: /\bentries\b/ });

    await b.check();
    expect(await entries(b)).toEqual(untouched);
    expect(await markers(b)).toEqual([]);

    await b.check();
    expect(await entries(b)).toEqual(merged);
    expect(await markers(b)).toEqual(foodMarker);
    expect(await holdings(a)).toEqual(await holdings(b));
  });

  it.each([
    ['before the write', false, untouched],
    ['after the write, its answer lost', true, merged],
  ])('a cut %s leaves the whole merge or nothing', async (_, done, stored) => {
    const [a, b] = await waitingForB();
    b.disk.cutAtWrite({ matching: /\bentries\b/, done });

    await b.check();
    expect(b.dead).toBe(true);
    await b.restart({ connect: false });
    expect(await entries(b)).toEqual(stored);

    await b.connect();
    await b.check();
    expect(await entries(b)).toEqual(merged);
    expect(await markers(b)).toEqual(foodMarker);
    expect(await holdings(a)).toEqual(await holdings(b));
  });
});
