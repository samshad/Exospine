/** M5.5 build plan §6: Remove and Save on an Entry, and one replaced among 50. */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { EntryId, MinorUnits } from '@/domain';

import { createEntryStatement } from '../repositories/entries-repository';
import { openSaves, type Saves } from './helpers/attachment-saves';
import {
  groceries,
  links,
  money,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  removed,
  trashed,
} from './helpers/attachment-saves-rows';
import { attachmentId, EDITED, powerSwitch, stored } from './helpers/attachment-saves-s1';
import { storedAttachment } from './helpers/attachments';
import { createWorld, tick } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const newAmount = { amount: 5000 as MinorUnits };
const without = { money: [EDITED, NEIGHBOUR], links: [NEIGHBOUR_LINK] };

/** $45.00 with its photo, both stored. */
async function withPhoto() {
  const app = await openSaves(world);
  const { seen } = await powerSwitch(app);
  await app.saveNew(groceries(), { add: [await app.upload('a.png')] });
  await app.settled();
  const id = await attachmentId(app, 'a.png');
  return { app, id, seen, remove: () => app.saveEdit('e1', newAmount, { remove: [id] }) };
}

/** SRS 03: "The file stays in Drive." */
async function expectRemovedOnce(app: Saves, id: string) {
  await app.settled();
  // A trash request would follow the write at once; 200 ms is ample.
  await tick(200);
  expect(await stored(app)).toEqual(without);
  expect(await removed(app.device)).toEqual([id]);
  expect(app.drive.files().map((file) => file.name)).toEqual(['a.png']);
  expect(trashed(app.drive)).toEqual([]);
  expect(app.drive.calls).not.toContain('trash');
}

describe('a photo removed while the amount goes from $45.00 to $50.00', () => {
  it('one write: the row gone, one Delete Marker, the file stays in Drive', async () => {
    const { app, id, remove, seen } = await withPhoto();
    const writes = seen.length;

    expect(await remove()).toBeNull();

    expect(seen.length - writes).toBe(1);
    await expectRemovedOnce(app, id);
  });

  it('kept by storage, then sent: the same, with one marker', async () => {
    const { app, id, remove } = await withPhoto();
    const before = await stored(app);
    const works = app.device.disk.refuseWrites(/entry_attachments/);

    expect(String(await remove())).toContain('Not saved yet');
    expect(await stored(app)).toEqual(before);
    works();
    await app.storageBack();

    await expectRemovedOnce(app, id);
  });

  it('removed and saved a second time: still one marker', async () => {
    const { app, id, remove } = await withPhoto();

    await remove();
    await remove();

    await expectRemovedOnce(app, id);
  });

  it('removed twice while storage refuses, then sent: still one marker', async () => {
    const { app, id, remove } = await withPhoto();
    const works = app.device.disk.refuseWrites(/entry_attachments/);

    await remove();
    await remove();
    works();
    await app.storageBack();

    await expectRemovedOnce(app, id);
  });
});

const numbers = Array.from({ length: 50 }, (_, index) => String(index + 1).padStart(2, '0'));
const full = [
  createEntryStatement(groceries()),
  ...numbers.map((n) =>
    storedAttachment({
      id: `at-${n}`,
      entryId: 'e1' as EntryId,
      driveFileId: `drive-file-${n}`,
      fileName: `f${n}.png`,
    }),
  ),
];
const names = numbers.map((n) => `e1 f${n}.png`);

describe('an Entry that holds 50 attachments', () => {
  it('one removed and one added: 50, the new one in, by one write', async () => {
    const app = await openSaves(world, { seed: full });
    const { seen } = await powerSwitch(app);
    const added = await app.upload('new.png');
    const writes = seen.length;

    expect(await app.saveEdit('e1', newAmount, { add: [added], remove: ['at-01'] })).toBeNull();

    expect(seen.length - writes).toBe(1);
    expect(await money(app.device)).toEqual([EDITED, NEIGHBOUR]);
    expect(await links(app.device)).toEqual(
      ['e1 new.png', ...names.slice(1), NEIGHBOUR_LINK].sort(),
    );
    expect(await removed(app.device)).toEqual(['at-01']);
    await app.settled();
    expect(app.messages()).toEqual([]);
  });

  it('one added without a removal: the $50.00 is saved, 50 stay, and it is said', async () => {
    const app = await openSaves(world, { seed: full });
    const added = await app.upload('new.png');

    expect(await app.saveEdit('e1', newAmount, { add: [added] })).toBeNull();

    await waitFor(() => {
      expect(app.messages()).toEqual(['An entry can hold 50 attachments.']);
    });
    await app.settled();
    await waitFor(() => {
      expect(trashed(app.drive)).toEqual(['new.png']);
    });
    expect(await money(app.device)).toEqual([EDITED, NEIGHBOUR]);
    expect(await links(app.device)).toEqual([...names, NEIGHBOUR_LINK]);
    expect(await removed(app.device)).toEqual([]);
  });
});
