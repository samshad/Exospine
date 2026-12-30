/**
 * Plan §9 and §10, Erase All Data: a Device that never joined looks at Drive after the marker is
 * written and before the old files are gone. `a` has `old` $12.00, `b` has `three` $9.75.
 */
import { afterEach, describe, expect, it } from 'vitest';

import { amountsOf } from './helpers/sync-actions';
import { deviceFiles, ownFileName } from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';
import { filed } from './helpers/sync-hang-cases';
import { paid, startAtEpoch } from './helpers/sync-replace-checks';
import { deviceEpochs, epochMarker, noticeKinds, safetyFiles } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

const writes = (device: Device) =>
  device.net.sent.filter((one) => one.op === 'create' || one.op === 'update');

/**
 * `b` sends nothing and holds only its own. A question may show, but neither answer may take
 * anything from the files being erased, or send anything.
 */
async function waits(b: Device) {
  for (const answer of ['combine', 'replace'] as const) {
    expect(await b.database.sync[answer]()).not.toEqual({ kind: 'done' });
    await b.quiet();
  }
  expect(writes(b)).toEqual([]);
  expect(await amountsOf(b)).toEqual({ three: 975 });
}

describe('§9/§10 a Device that never joined, during an Erase All Data', () => {
  it('uploads nothing while the old files are there, then its own data by itself', async () => {
    startAtEpoch(world.drive, 3);
    const a = await world.device({ seed: [paid('old')] });
    const oldName = await ownFileName(a);
    world.drive.failNext('remove', 'failed');
    expect(await a.database.sync.eraseAll()).toEqual({ kind: 'waiting' });
    await a.quiet();
    const [marker] = epochMarker(world.drive);
    expect(marker).toMatchObject({ epoch: 4, erasedEpoch: 4 });
    const there = JSON.stringify(world.drive.files());
    expect(deviceFiles(world.drive).map((file) => file.name)).toContain(oldName);

    const b = await world.device({ seed: [paid('three')] });
    await b.check();

    await waits(b);
    expect(JSON.stringify(world.drive.files())).toBe(there);
    await b.restart();
    await waits(b);
    expect(JSON.stringify(world.drive.files())).toBe(there);

    await a.check();
    expect(a.status().job).toBeNull();
    expect(deviceFiles(world.drive).map((file) => file.name)).not.toContain(oldName);
    await b.check();

    for (let start = 0; start < 2; start += 1) {
      expect(noticeKinds(b)).toEqual([]);
      expect(await amountsOf(b)).toEqual({ three: 975 });
      expect(await filed(world, b)).toEqual({ three: 975 });
      expect(await amountsOf(a)).toEqual({});
      expect(deviceFiles(world.drive)).toHaveLength(1);
      expect(deviceEpochs(world.drive)).toEqual([{ epoch: '4', restoreId: marker?.restoreId }]);
      expect(safetyFiles(world.drive)).toEqual([]);
      // No file in Drive holds the erased Entry.
      for (const file of world.drive.files()) expect(file.text).not.toContain('"old"');
      await b.restart();
      await b.check();
    }
  });
});
