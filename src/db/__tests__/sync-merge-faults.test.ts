/** Plan §5, money-write cases of a merge, on the second of two Devices. */
import { afterEach, describe, expect, it } from 'vitest';

import { clearDeviceStatements } from '../snapshot/clear-device';
import {
  apart,
  deleteEntry,
  editEntry,
  entries,
  entryStatement,
  holdings,
  markers,
  uploadedIds,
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

/** A person's save that reaches the database while the merge is planned but not yet written. */
const editStatement = (id: string, amount: number, at: number) => ({
  sql: 'UPDATE entries SET amount = ?, updated_at = ? WHERE id = ?',
  params: [amount, at, id],
});

describe('§5 something lands between the read and the write of a merge', () => {
  it('a save: the merge fails whole, plans again, and loses nothing that was saved', async () => {
    const [a, b] = await waitingForB();
    // Newer than what the merge brings for the same two Entries, and one new Entry.
    b.disk.meanwhile(/\bentries\b/, (client) =>
      client.transaction([
        editStatement('rent', 999, 7000),
        editStatement('food', 555, 7000),
        entryStatement('during', 7000),
      ]),
    );

    await b.check();
    await b.check();
    await a.check();

    expect(b.disk.happened()).toBe(true);
    const kept = [
      { id: 'during', title: 'during', amount: 1200 },
      { id: 'food', title: 'food', amount: 555 },
      { id: 'rent', title: 'rent', amount: 999 },
    ];
    expect(await entries(b)).toEqual(kept);
    expect(await entries(a)).toEqual(kept);
    expect(await holdings(a)).toEqual(await holdings(b));
    expect(await uploadedIds(world.drive, b)).toEqual(['during', 'food', 'rent']);
  });

  it('a Clear This Device: the merge fails whole and no data comes back', async () => {
    const [a, b] = await waitingForB();
    const inDrive = world.drive.files().map((file) => file.text);
    b.disk.meanwhile(/\bentries\b/, (client) => client.transaction(clearDeviceStatements()));

    await b.check();

    expect(b.disk.happened()).toBe(true);
    // A cleared Device holds what one before its first run holds: the built-in Home Book only.
    const blank = await world.device({ firstRun: false, connect: false });
    expect(await holdings(b)).toEqual(await holdings(blank));
    expect(await b.query('SELECT * FROM sync_changes')).toEqual([]);
    expect(world.drive.files().map((file) => file.text)).toEqual(inDrive);
    expect(await entries(a)).toEqual(merged);
  });
});
