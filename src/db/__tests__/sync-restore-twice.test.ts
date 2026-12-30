/** Plan §4, §10, §14 (QB1): two Restores, at once and across a cut, and one button pressed twice. */
import { afterEach, describe, expect, it } from 'vitest';

import { entryIds } from './helpers/sync-data';
import {
  copiesFor,
  everywhere,
  literal,
  type Named,
  paid,
  startAtEpoch,
} from './helpers/sync-replace-checks';
import { createWorld, type Device } from './helpers/sync-devices';
import { backupOf, deviceEpochs, epochMarker, noticeKinds } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** Both hold `one`, `three` and `two`; one Backup has only `one`, the other `one` and `two`. */
async function twoBackups() {
  startAtEpoch(world.drive, 3);
  const a = await world.device({ seed: [paid('one')] });
  const first = await backupOf(a);
  await a.save('entry:two', [paid('two')]);
  await a.quiet();
  const second = await backupOf(a);
  await a.save('entry:three', [paid('three')]);
  await a.quiet();
  const b = await world.device();
  return { a, b, first, second };
}

/** Every Device holds `ids`, and Drive has a file at the marker's own place. */
async function allOn(devices: Device[], ids: Named[], epoch: number) {
  const marker = epochMarker(world.drive);
  expect(marker).toMatchObject([{ epoch, erasedEpoch: 0 }]);
  await everywhere(world.drive, devices, ids);
  markerHasFile();
}

/** Some Device file is at the marker's own epoch and `restoreId`. */
function markerHasFile() {
  const marker = epochMarker(world.drive)[0];
  expect(deviceEpochs(world.drive)).toContainEqual({
    epoch: String(marker?.epoch),
    restoreId: marker?.restoreId,
  });
}

describe('§10 two Restores at once', () => {
  it.each(['a first', 'b first'])('the marker that stands wins everywhere (%s)', async (order) => {
    const { a, b, first, second } = await twoBackups();
    const presses = [
      () => a.database.sync.restore(first, 0),
      () => b.database.sync.restore(second, 0),
    ];
    if (order === 'b first') presses.reverse();
    await Promise.all(presses.map((press) => press()));
    await a.quiet();
    await b.quiet();
    await world.settle();

    const onlyOne = (await entryIds(a)).length === 1;
    const winner: Named[] = onlyOne ? ['one'] : ['one', 'two'];
    const loser: Named[] = onlyOne ? ['one', 'two'] : ['one'];
    const marker = epochMarker(world.drive)[0];
    expect(marker?.epoch).toBeGreaterThan(3);
    await allOn([a, b], winner, marker?.epoch ?? 0);
    // The other one's data is in a Safety Backup.
    expect(copiesFor(world.drive, 'take-over')).toContainEqual(literal(loser));
  });

  it('cut between its upload and its marker while the other restores: counted again', async () => {
    const { a, b, first, second } = await twoBackups();
    // The updates of `b`'s Restore are its file, then the marker.
    b.net.cutAt('update', { skip: 1 });
    void b.database.sync.restore(second, 0);
    await b.quiet();
    expect(b.dead).toBe(true);
    expect(epochMarker(world.drive)).toMatchObject([{ epoch: 3, restoreId: 'r0' }]);
    expect(deviceEpochs(world.drive).map((one) => one.epoch)).toContain('4');
    markerHasFile();

    await a.database.sync.restore(first, 0);
    await a.quiet();
    expect(epochMarker(world.drive)).toMatchObject([{ epoch: 4 }]);
    markerHasFile();

    await b.restart();
    await world.settle();

    await allOn([a, b], ['one', 'two'], 5);
    expect(b.status().job).toBeNull();
    expect(noticeKinds(a)).toEqual(['restored']);
    expect(copiesFor(world.drive, 'take-over')).toContainEqual(literal(['one']));
  });
});

describe('§10 money-write case "Pressed twice"', () => {
  it('makes one action', async () => {
    const { a, b, first } = await twoBackups();
    await Promise.all([b.database.sync.restore(first, 0), b.database.sync.restore(first, 0)]);
    await b.quiet();
    await world.settle();

    await allOn([a, b], ['one'], 4);
    // One Safety Backup of the Restore on `b`, one of the take-over on `a`.
    const all = literal(['one', 'three', 'two']);
    expect(copiesFor(world.drive, 'restore')).toEqual([all]);
    expect(copiesFor(world.drive, 'take-over')).toEqual([all]);
  });
});
