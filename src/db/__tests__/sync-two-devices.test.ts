/** Plan §9 and §3 (QB1): upload, check and merge between two whole Devices. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  addEntry,
  apart,
  deleteEntry,
  editEntry,
  entries,
  entryIds,
  entryStatement,
  holdings,
  markers,
  uploaded,
  uploadedIds,
} from './helpers/sync-data';
import { createWorld, tick } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const pair = async (...ids: string[]) => {
  const a = await world.device({ seed: ids.map((id) => entryStatement(id)) });
  const b = await world.device();
  return [a, b] as const;
};

describe('§9 upload', () => {
  it('uploads the first data without a question, and the second Device takes it', async () => {
    const [a, b] = await pair('rent');

    expect(await uploadedIds(world.drive, a)).toEqual(['rent']);
    expect(await entryIds(b)).toEqual(['rent']);
    expect(a.status().notices).toEqual([]);
    expect(b.status().notices).toEqual([]);
  });

  it('uploads at once after a save, with no check asked for', async () => {
    const a = await world.device();

    await addEntry(a, 'coffee');
    await a.quiet();

    expect(await uploadedIds(world.drive, a)).toEqual(['coffee']);
    expect(a.status()).toMatchObject({ activity: 'up-to-date', waiting: 0, trouble: null });
  });

  it('makes one run at a time, and a save during a run gets one more pass', async () => {
    const a = await world.device();
    const release = world.drive.hold('update');
    const sentBefore = a.net.sent.length;
    await addEntry(a, 'first');
    await vi.waitFor(() => {
      expect(a.net.sent.slice(sentBefore).map((one) => one.op)).toContain('update');
    });
    const whileHeld = a.net.sent.length;

    await addEntry(a, 'second');
    a.database.sync.checkNow();
    await tick(300);
    expect(a.net.sent).toHaveLength(whileHeld);
    expect(a.status().activity).toBe('uploading');

    release();
    await a.quiet();
    expect(await uploadedIds(world.drive, a)).toEqual(['first', 'second']);
    expect(a.status()).toMatchObject({ activity: 'up-to-date', waiting: 0 });
    const uploads = a.net.sent.slice(sentBefore).filter((one) => one.op === 'update');
    expect(uploads).toHaveLength(2);
  });
});

describe('§3 changes reach the other Device, both ways', () => {
  it('an edit, a new item and a delete cross over; both end equal', async () => {
    const [a, b] = await pair('rent', 'food');

    await editEntry(a, 'rent', { amount: 150_000 }, 5000);
    await addEntry(a, 'from-a');
    await a.quiet();
    await addEntry(b, 'from-b');
    await deleteEntry(b, 'food', 6000);
    await b.quiet();
    await world.settle();

    const expected = [
      { id: 'from-a', title: 'from-a', amount: 1200 },
      { id: 'from-b', title: 'from-b', amount: 1200 },
      { id: 'rent', title: 'rent', amount: 150_000 },
    ];
    expect(await entries(a)).toEqual(expected);
    expect(await entries(b)).toEqual(expected);
    expect(await holdings(a)).toEqual(await holdings(b));
    expect(await markers(a)).toContainEqual({
      table_name: 'entries',
      row_id: 'food',
      deleted_at: 6000,
    });
    expect(await uploadedIds(world.drive, a)).toEqual(['from-a', 'from-b', 'rent']);
    expect(await uploadedIds(world.drive, b)).toEqual(['from-a', 'from-b', 'rent']);
    expect(a.status()).toMatchObject({ waiting: 0, activity: 'up-to-date' });
    expect(b.status()).toMatchObject({ waiting: 0, activity: 'up-to-date' });
    const binned = await b.query('SELECT id FROM recently_deleted');
    expect(await a.query('SELECT id FROM recently_deleted')).toEqual(binned);
    expect(binned).toHaveLength(1);
  });

  it.each([
    ['the second Device', 5000, 6000, 222],
    ['the first Device', 6000, 5000, 111],
  ])('both edit one item: the newer edit, on %s, stands on both', async (_, atA, atB, amount) => {
    const [a, b] = await pair('rent');

    await apart([a, b], async () => {
      await editEntry(a, 'rent', { amount: 111 }, atA);
      await editEntry(b, 'rent', { amount: 222 }, atB);
    });

    for (const device of [a, b]) {
      expect(await entries(device)).toEqual([{ id: 'rent', title: 'rent', amount }]);
      const rows = (await uploaded(world.drive, device)).entries;
      expect(rows.map((row) => [row.id, row.amount])).toEqual([['rent', amount]]);
    }
    expect(await holdings(a)).toEqual(await holdings(b));
  });

  it.each([
    ['newer than the edit', 6000, 5000],
    ['at the same millisecond (deleted_at >= updated_at)', 6000, 6000],
  ])('a delete %s removes the item on both', async (_, deletedAt, editedAt) => {
    const [a, b] = await pair('rent', 'food');

    await apart([a, b], async () => {
      await deleteEntry(a, 'rent', deletedAt);
      await editEntry(b, 'rent', { amount: 999 }, editedAt);
    });

    for (const device of [a, b]) expect(await entryIds(device)).toEqual(['food']);
    expect(await uploadedIds(world.drive, b)).toEqual(['food']);
    expect(await holdings(a)).toEqual(await holdings(b));
  });

  it('an edit newer than the delete keeps the item on both, once', async () => {
    const [a, b] = await pair('rent');

    await apart([a, b], async () => {
      await deleteEntry(a, 'rent', 6000);
      await editEntry(b, 'rent', { amount: 999 }, 7000);
    });

    for (const device of [a, b]) {
      expect(await entries(device)).toEqual([{ id: 'rent', title: 'rent', amount: 999 }]);
      const rows = (await uploaded(world.drive, device)).entries;
      expect(rows.map((row) => [row.id, row.amount])).toEqual([['rent', 999]]);
    }
    expect(await holdings(a)).toEqual(await holdings(b));
    expect(await uploadedIds(world.drive, a)).toEqual(['rent']);
  });
});
