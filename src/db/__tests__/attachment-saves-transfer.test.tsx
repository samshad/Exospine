/** M5.5 build plan §6: a Transfer of $45.00 from Cash to Savings, saved with Attachments. */
import { afterEach, describe, expect, it } from 'vitest';

import { openSaves } from './helpers/attachment-saves';
import {
  links,
  money,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  removed,
  trashed,
  watchOrder,
} from './helpers/attachment-saves-rows';
import { halvesAt, pickPhoto } from './helpers/attachment-saves-s2';
import {
  createTransfer,
  editTransfer,
  expectShownByBoth,
  openTransfer,
} from './helpers/attachment-saves-r3';
import { entriesOn } from './helpers/sync-attachments';
import { createWorld, tick } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

describe('a new Transfer saved with a photo', () => {
  it('already up: both halves and one row are stored by one write', async () => {
    const app = await openSaves(world);
    const photo = await pickPhoto(app, true);
    const writes = app.device.disk.writes();

    expect(await createTransfer(app, [photo.id])).toBeNull();

    expect(app.device.disk.writes() - writes).toBe(1);
    // Read before the uploads settle: a photo that is linked late is not here yet.
    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
    await app.settled();
    expect(await money(app.device)).toEqual([...halvesAt(4500), NEIGHBOUR]);
    await expectShownByBoth(app, ['a.png']);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
  });

  it('still going up: both halves at once, then one link that makes each half newer once', async () => {
    const app = await openSaves(world);
    const order = await watchOrder(app.device);
    const photo = await pickPhoto(app, false);

    expect(await createTransfer(app, [photo.id])).toBeNull();

    expect(await money(app.device)).toEqual([...halvesAt(4500), NEIGHBOUR]);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
    const before = await entriesOn(app.device);

    photo.release();
    await app.settled();

    const after = await entriesOn(app.device);
    const newer = after.filter((row, i) => Number(row.updated_at) > Number(before[i]?.updated_at));
    expect(newer.map((row) => row.id)).toEqual(['e1', 'e2']);
    expect(after.map((row, i) => ({ ...row, updated_at: before[i]?.updated_at }))).toEqual(before);
    const log = await order();
    expect(log.filter((line) => line.startsWith('link'))).toEqual(['link a.png']);
    expect(log.filter((line) => line.endsWith('again')).sort()).toEqual([
      'entry e1 again',
      'entry e2 again',
    ]);
    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
    await expectShownByBoth(app, ['a.png']);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
  });

  it.each(['entries', 'entry_attachments'])(
    'storage refuses %s for a while: halves and photo land together, once',
    async (table) => {
      const app = await openSaves(world);
      const photo = await pickPhoto(app, true);
      const works = app.device.disk.refuseWrites(new RegExp(`INTO ${table}\\b`, 'i'));

      expect(String(await createTransfer(app, [photo.id]))).toContain('Not saved yet');

      expect(await money(app.device)).toEqual([NEIGHBOUR]);
      expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
      expect(app.unsaved()).toBe(1);

      works();
      await app.storageBack();
      await app.settled();

      expect(await money(app.device)).toEqual([...halvesAt(4500), NEIGHBOUR]);
      expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
      await expectShownByBoth(app, ['a.png']);
      expect(trashed(app.drive)).toEqual([]);
    },
  );
});

describe('an edit of a Transfer', () => {
  it.each([
    ['the out half', 'e1', 'e2'],
    ['the in half', 'e2', 'e1'],
  ])(
    'new amount, one receipt added and one removed from %s, in one write',
    async (_, goneOn, keptOn) => {
      const app = await openTransfer(world, goneOn, keptOn);
      const photo = await pickPhoto(app, true);
      const writes = app.device.disk.writes();
      const both = ['e1 a.png', `${keptOn} kept.pdf`, NEIGHBOUR_LINK].sort();

      expect(await editTransfer(app, photo.id)).toBeNull();

      expect(app.device.disk.writes() - writes).toBe(1);
      expect(await links(app.device)).toEqual(both);
      await app.settled();
      // A wrong request to the trash goes out at once; 200 ms is ample.
      await tick(200);
      expect(await money(app.device)).toEqual([...halvesAt(5000), NEIGHBOUR]);
      expect(await links(app.device)).toEqual(both);
      await expectShownByBoth(app, ['a.png', 'kept.pdf']);
      expect(await removed(app.device)).toEqual(['at-gone']);
      expect(app.drive.calls).not.toContain('trash');
    },
  );
});
