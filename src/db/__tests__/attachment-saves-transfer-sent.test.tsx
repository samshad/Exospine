/** M5.5 build plan §6: a Transfer whose save with Attachments is sent again, or refused for good. */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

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
import { deleteSavingsBeforeRetry, stored } from './helpers/attachment-saves-s1';
import { expectBackOnFormThenDropped, halvesAt, pickPhoto } from './helpers/attachment-saves-s2';
import {
  createTransfer,
  editTransfer,
  expectShownByBoth,
  openStandard,
  openTransfer,
  switchToTransfer,
} from './helpers/attachment-saves-r3';
import { createWorld, tick } from './helpers/sync-devices';
import { storeOf } from './helpers/sync-uploads';

const world = createWorld();
afterEach(() => {
  world.end();
});

const NEW = {
  name: 'a new Transfer with a photo',
  open: () => openSaves(world),
  save: (app: Saves, photo: string) => createTransfer(app, [photo]),
  cents: 4500,
  shownFiles: ['a.png'],
  linkRows: ['e1 a.png', NEIGHBOUR_LINK],
  markers: [] as string[],
};

const SWITCH = {
  name: 'a switch with a photo and a removal',
  open: () => openStandard(world, groceries()),
  save: (app: Saves, photo: string) => switchToTransfer(app, groceries(), photo),
  cents: 4500,
  shownFiles: ['a.png', 'old.pdf'],
  linkRows: ['e1 a.png', 'e1 old.pdf', NEIGHBOUR_LINK],
  markers: ['at-gone'],
};

const EDIT = {
  name: 'an edit to $50.00 with a photo and a removal',
  open: () => openTransfer(world, 'e2', 'e1'),
  save: editTransfer,
  cents: 5000,
  shownFiles: ['a.png', 'kept.pdf'],
  linkRows: ['e1 a.png', 'e1 kept.pdf', NEIGHBOUR_LINK],
  markers: ['at-gone'],
};

/** Both halves, every Attachment row, and one marker for each removal. */
async function expectSavedOnce(app: Saves, one: typeof NEW) {
  expect(await money(app.device)).toEqual([...halvesAt(one.cents), NEIGHBOUR]);
  expect(await links(app.device)).toEqual(one.linkRows);
  await expectShownByBoth(app, one.shownFiles);
  expect(await removed(app.device)).toEqual(one.markers);
}

describe('the answer to the save is lost, and it is sent again', () => {
  it.each([NEW, SWITCH])('$name: everything once, nothing in the trash', async (one) => {
    const app = await one.open();
    const photo = await pickPhoto(app, true);
    app.device.disk.failWrite({ done: true, matching: /\bentry_attachments\b/ });

    expect(String(await one.save(app, photo.id))).toContain('Not saved yet');
    expect(app.unsaved()).toBe(1);
    await expectSavedOnce(app, one);

    await app.storageBack();
    await app.settled();
    // A discard asks for the trash as soon as the upload leaves the list; 200 ms is ample.
    await tick(200);

    await expectSavedOnce(app, one);
    expect(app.drive.files().map((file) => file.name)).toEqual(['a.png']);
    expect(trashed(app.drive)).toEqual([]);
    expect(app.drive.calls).not.toContain('trash');
    expect(app.messages()).toEqual([]);
  });
});

describe.each([SWITCH, EDIT])('$name, kept by storage and then sent', (one) => {
  it.each(['entries', 'entry_attachments'])(
    'storage refuses %s: nothing stored meanwhile, then all together, once',
    async (table) => {
      const app = await one.open();
      const photo = await pickPhoto(app, true);
      const before = { ...(await stored(app)), removed: await removed(app.device) };
      const works = app.device.disk.refuseWrites(new RegExp(`(INTO|UPDATE) ${table}\\b`, 'i'));

      expect(String(await one.save(app, photo.id))).toContain('Not saved yet');

      expect({ ...(await stored(app)), removed: await removed(app.device) }).toEqual(before);
      expect(app.unsaved()).toBe(1);

      works();
      await app.storageBack();
      await app.settled();
      await tick(200);

      await expectSavedOnce(app, one);
      expect(app.drive.calls).not.toContain('trash');
      expect(app.messages()).toEqual([]);
    },
  );
});

describe('a new Transfer refused for good: Savings was deleted before the retry', () => {
  it('neither half and no link; the photo is on the form, and dropped once left', async () => {
    const app = await openSaves(world);
    const photo = await pickPhoto(app, true);
    const works = app.device.disk.refuseWrites(/INTO entries\b/i);
    expect(String(await createTransfer(app, [photo.id]))).toContain('Not saved yet');
    works();
    deleteSavingsBeforeRetry(app);

    await app.storageBack();

    const owner = () =>
      storeOf(app.device)
        .getUploads()
        .find((upload) => upload.id === photo.id)?.owner.kind;
    await waitFor(() => {
      expect(owner()).toBe('editor');
    });
    expect(app.device.disk.happened()).toBe(true);
    expect(app.unsaved()).toBe(0);
    // Longer than the 2 s after which a photo that no editor holds is discarded.
    await tick(2500);
    expect(app.stateOf(photo.id)).toBe('done');
    expect(app.drive.calls).not.toContain('trash');
    expect(await money(app.device)).toEqual([NEIGHBOUR]);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);

    await expectBackOnFormThenDropped(app, photo);

    expect(trashed(app.drive)).toEqual(['a.png']);
    expect(await money(app.device)).toEqual([NEIGHBOUR]);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
  });
});
