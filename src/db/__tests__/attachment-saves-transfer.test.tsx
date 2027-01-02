/** M5.5 build plan §6: a Transfer of $45.00 from Cash to Savings, saved with Attachments. */
import { afterEach, describe, expect, it } from 'vitest';

import { getTransferHalves } from '../repositories/entries-repository';
import type { EntryEditFields } from '../repositories/entry-columns';
import { createTransferStatements } from '../repositories/transfer-statements';
import { openSaves, type Saves } from './helpers/attachment-saves';
import {
  links,
  money,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  removed,
  trashed,
  watchOrder,
} from './helpers/attachment-saves-rows';
import {
  halvesAt,
  oldReceipt,
  pickPhoto,
  shown,
  transferHalves,
} from './helpers/attachment-saves-s2';
import { entriesOn } from './helpers/sync-attachments';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const create = (app: Saves, add: string[]) =>
  app.saveTransfer({
    kind: 'create',
    halves: transferHalves(),
    next: [],
    attachments: { add, remove: [] },
  });

/** Both halves show these files, and `rows` is how many rows of the Transfer hold them. */
async function expectShown(app: Saves, names: string[]) {
  expect(await shown(app.device, 'e1', 'g1')).toEqual(names);
  expect(await shown(app.device, 'e2', 'g1')).toEqual(names);
  expect(await links(app.device)).toHaveLength(names.length + 1);
  expect(await links(app.device)).toContain(NEIGHBOUR_LINK);
}

describe('a new Transfer saved with a photo', () => {
  it('already up: both halves and one row are stored by one write', async () => {
    const app = await openSaves(world);
    const photo = await pickPhoto(app, true);
    const writes = app.device.disk.writes();

    expect(await create(app, [photo.id])).toBeNull();

    expect(app.device.disk.writes() - writes).toBe(1);
    await app.settled();
    expect(await money(app.device)).toEqual([...halvesAt(4500), NEIGHBOUR]);
    await expectShown(app, ['a.png']);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
  });

  it('still going up: both halves at once, then one link that makes each half newer once', async () => {
    const app = await openSaves(world);
    const order = await watchOrder(app.device);
    const photo = await pickPhoto(app, false);

    expect(await create(app, [photo.id])).toBeNull();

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
    await expectShown(app, ['a.png']);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
  });

  it.each(['entries', 'entry_attachments'])(
    'storage refuses %s for a while: halves and photo land together, once',
    async (table) => {
      const app = await openSaves(world);
      const photo = await pickPhoto(app, true);
      const works = app.device.disk.refuseWrites(new RegExp(`INTO ${table}\\b`, 'i'));

      expect(String(await create(app, [photo.id]))).toContain('Not saved yet');

      expect(await money(app.device)).toEqual([NEIGHBOUR]);
      expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
      expect(app.unsaved()).toBe(1);

      works();
      await app.storageBack();
      await app.settled();

      expect(await money(app.device)).toEqual([...halvesAt(4500), NEIGHBOUR]);
      await expectShown(app, ['a.png']);
      expect(trashed(app.drive)).toEqual([]);
    },
  );
});

describe('an edit of a Transfer', () => {
  const FIELDS: EntryEditFields = ['amount'];

  it.each([
    ['the out half', 'e1', 'e2'],
    ['the in half', 'e2', 'e1'],
  ])(
    'new amount, one receipt added and one removed from %s, in one write',
    async (_, goneOn, keptOn) => {
      const app = await openSaves(world, {
        seed: [
          ...createTransferStatements(transferHalves()),
          oldReceipt('gone', goneOn),
          oldReceipt('kept', keptOn),
        ],
      });
      const photo = await pickPhoto(app, true);
      const [out, into] = await getTransferHalves(app.device.database.client, 'g1');
      if (!out || !into) throw new Error('no transfer');
      const halves = transferHalves(5000).map((half, i) => ({
        ...(i === 0 ? out : into),
        amount: half.amount,
        updatedAt: Date.now() as typeof half.updatedAt,
      }));
      const writes = app.device.disk.writes();

      expect(
        await app.saveTransfer({
          kind: 'edit',
          halves: [halves[0] ?? out, halves[1] ?? into],
          next: [],
          fields: FIELDS,
          attachments: { add: [photo.id], remove: ['at-gone'] },
        }),
      ).toBeNull();

      expect(app.device.disk.writes() - writes).toBe(1);
      await app.settled();
      expect(await money(app.device)).toEqual([...halvesAt(5000), NEIGHBOUR]);
      await expectShown(app, ['a.png', 'kept.pdf']);
      expect(await removed(app.device)).toEqual(['at-gone']);
    },
  );
});
