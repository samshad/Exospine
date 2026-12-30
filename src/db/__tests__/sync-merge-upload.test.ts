/**
 * Plan §9, "A run": upload when "the merge changed something". That is still owed after the upload
 * fails or is cut and the app starts again, with no new save.
 */
import { afterEach, describe, expect, it } from 'vitest';

import { dataOf, deleteEntry, deviceFiles, markers, ownFileName } from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';
import { heldMoney, literal, type Named, paid } from './helpers/sync-replace-checks';
import { removeDevice } from './helpers/sync-replace-rows';
import { behindBack, noticeKinds } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** Both hold `old` and `later`, both in Drive; `a` deletes `later` and `b` has not looked yet. */
async function deletedOnA() {
  const a = await world.device({ seed: [paid('old'), paid('later')] });
  const b = await world.device();
  await behindBack(b, async () => {
    await deleteEntry(a, 'later', 2000);
    await a.quiet();
  });
  return { a, b };
}

async function textOf(device: Device) {
  const name = await ownFileName(device);
  return deviceFiles(world.drive).find((file) => file.name === name)?.text;
}

/** The Entries and Delete Markers of a Device's file in Drive; null: it has no file. */
async function inFile(device: Device) {
  const text = await textOf(device);
  if (text === undefined) return null;
  const data = dataOf(text);
  return {
    entries: data.entries.map((row) => `${row.id} ${row.title} ${String(row.amount)}`).sort(),
    markers: data.delete_markers.map((row) => `${row.table_name} ${row.row_id}`).sort(),
  };
}

const onDevice = async (device: Device) => ({
  entries: await heldMoney(device),
  markers: (await markers(device)).map((row) => `${row.table_name} ${row.row_id}`),
});

/** A Device or a file with exactly these Entries, and the Delete Marker of `later`. */
const without = (...ids: Named[]) => ({ entries: literal(ids), markers: ['entries later'] });

describe('§9 the upload a merge owes, after a restart', () => {
  it('the upload fails: the file of `b` loses the Entry without a new save', async () => {
    const { b } = await deletedOnA();
    b.net.failAt('update');
    await b.check();
    expect(b.net.failed()).toBe(true);
    // The merge is stored here, and the file is still the old one.
    expect(await onDevice(b)).toEqual(without('old'));
    expect((await inFile(b))?.entries).toEqual(literal(['later', 'old']));

    await b.restart();
    await b.check();

    expect(await inFile(b)).toEqual(without('old'));
  });

  it('the upload is cut, then `a` is removed: no Device gets the Entry back', async () => {
    const { a, b } = await deletedOnA();
    b.net.cutAt('update');
    b.database.sync.checkNow();
    await b.quiet();
    expect(b.dead).toBe(true);

    await b.restart();
    await b.check();

    // The removal, as another Device would do it (this app has no button for it, and obeying the
    // marker keeps the file): the marker, and `a`'s file, which holds the Delete Marker, goes.
    const name = await ownFileName(a);
    await removeDevice(world, a);
    await a.check();
    expect(noticeKinds(a)).toEqual(['removed']);
    for (const file of deviceFiles(world.drive).filter((one) => one.name === name)) {
      await world.drive.remove(file.id);
    }

    const c = await world.device();
    await world.settle();

    expect(deviceFiles(world.drive).map((file) => file.name)).not.toContain(name);
    // One comparison, so that a failure shows what each Device and file holds.
    expect({
      b: await onDevice(b),
      c: await onDevice(c),
      fileOfB: await inFile(b),
      fileOfC: await inFile(c),
    }).toEqual({
      b: without('old'),
      c: without('old'),
      fileOfB: without('old'),
      fileOfC: without('old'),
    });
  });
});
