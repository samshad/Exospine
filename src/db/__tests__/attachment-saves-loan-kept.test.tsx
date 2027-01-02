/**
 * M5.5 build plan §6, "The save is held back in SQL", with a save that the Save Tracker kept: an
 * edit of a Loan payment from $45.00 to $50.00, which is refused when it is sent again.
 */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { Saves } from './helpers/attachment-saves';
import {
  CHANGED,
  client,
  editLinked,
  loanMoney,
  OLD_ONLY,
  opened,
  paymentAt,
  PRINCIPAL,
  REPLACED,
} from './helpers/attachment-saves-r4';
import { links, NEIGHBOUR, removed, trashed } from './helpers/attachment-saves-rows';
import { createWorld, tick } from './helpers/sync-devices';
import { storeOf } from './helpers/sync-uploads';

const world = createWorld();
afterEach(() => {
  world.end();
});

const NOT_ADDED = 'The attachment was not added, because your change to the entry was not saved.';

/** `e1` as somebody else left it, at $120.00, and its Loan side as the payment of $45.00 made it. */
const THEIRS = {
  posted: [paymentAt(12000), PRINCIPAL, NEIGHBOUR],
  waiting: 95500,
  payments: ['e1'],
};

/** Finished photos on the open form of `e1`; `leave` leaves the form. */
async function addPhotos(app: Saves, names: readonly string[]) {
  const photos = names.map((name) => app.pick(name));
  await waitFor(() => {
    expect(photos.map(({ id }) => app.stateOf(id))).toEqual(names.map(() => 'done'));
  });
  return {
    ids: photos.map(({ id }) => id),
    leave: () => {
      photos.forEach((photo) => {
        photo.leave();
      });
    },
  };
}

/** The edit that adds the photos and removes `old.pdf`, kept because storage refuses it. */
async function keptEdit(names: readonly string[]) {
  const { app, stored } = await opened(world);
  const photos = await addPhotos(app, names);
  const works = app.device.disk.refuseWrites(/entry_attachments/i);
  expect(String(await editLinked(app, stored, photos.ids))).toContain('Not saved yet');
  return { app, photos, works };
}

/** Somebody else makes `e1` $120.00: past the Save Tracker, which would send it after ours. */
async function theyChange(app: Saves) {
  await client(app).query(
    "UPDATE entries SET amount = 12000, updated_at = updated_at + 1 WHERE id = 'e1'",
  );
}

/** Their Entry is as they left it, with its receipt and nothing of ours. */
async function expectOnlyTheirs(app: Saves) {
  expect(await loanMoney(app)).toEqual(THEIRS);
  expect(await links(app.device)).toEqual(OLD_ONLY);
  expect(await removed(app.device)).toEqual([]);
}

describe('a kept edit of a Loan payment that is refused when it is sent', () => {
  it('with the form still open: the photo is on the form again and stays there', async () => {
    const { app, photos, works } = await keptEdit(['a.png']);
    const onForm = () =>
      storeOf(app.device)
        .getUploads()
        .map(({ id, owner }) => [id, owner.kind]);
    const back = photos.ids.map((id) => [id, 'editor']);

    await theyChange(app);
    works();
    await app.storageBack();

    await waitFor(() => {
      expect(onForm()).toEqual(back);
    });
    // Longer than the 2 s after which an upload that nobody holds is gone.
    await tick(3000);
    expect(onForm()).toEqual(back);
    expect(app.unsaved()).toBe(0);
    await expectOnlyTheirs(app);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
    expect(app.drive.calls).not.toContain('trash');

    photos.leave();
    await app.settled();

    await waitFor(() => {
      expect(trashed(app.drive)).toEqual(['a.png']);
    });
    await expectOnlyTheirs(app);
  });

  it.each([
    ['one photo', ['a.png']],
    ['two photos', ['a.png', 'b.png']],
  ])('with the form closed, %s: told for each, and trashed', async (_, names) => {
    const { app, photos, works } = await keptEdit(names);
    photos.leave();

    await theyChange(app);
    works();
    await app.storageBack();

    await app.settled();
    await waitFor(() => {
      expect(trashed(app.drive).sort()).toEqual(names);
    });
    // A second message for the same upload would follow at once; 200 ms is ample.
    await tick(200);
    expect(app.messages()).toEqual(names.map(() => NOT_ADDED));
    await expectOnlyTheirs(app);
  });

  it('twin, nobody else changed it: stored with its photo and its removal, no message', async () => {
    const { app, photos, works } = await keptEdit(['a.png']);
    photos.leave();

    works();
    await app.storageBack();

    await app.settled();
    // As long as the other tests give a message or a discard to appear, and longer.
    await tick(3000);
    expect(await loanMoney(app)).toEqual(CHANGED);
    expect(await links(app.device)).toEqual(REPLACED);
    expect(await removed(app.device)).toEqual(['at-old']);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
    expect(app.drive.calls).not.toContain('trash');
  });
});
