/**
 * M5.5 build plan §6 with a Loan payment: the answer to its save is lost and it is sent again, and
 * its upload is still going up at the save.
 */
import { afterEach, describe, expect, it } from 'vitest';

import type { Saves } from './helpers/attachment-saves';
import {
  addLinked,
  BOTH,
  CHANGED,
  editLinked,
  loanMoney,
  OLD_ONLY,
  opened,
  openWithLoan,
  PAID,
  REPLACED,
} from './helpers/attachment-saves-r4';
import { links, removed, trashed } from './helpers/attachment-saves-rows';
import { pickPhoto } from './helpers/attachment-saves-s2';
import { createWorld, tick } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** The write lands, its answer does not, and the kept save is sent again. */
async function sentAgain(app: Saves, press: () => Promise<unknown>) {
  app.device.disk.failWrite({ done: true, matching: /entry_attachments/i });
  expect(String(await press())).toContain('Not saved yet');
  await app.storageBack();
  await app.settled();
  // A discard asks for the trash as soon as the upload leaves the list; 200 ms is ample.
  await tick(200);
}

/** One file `a.png` in Drive, none asked into the trash, and no message. */
function expectFileKept(app: Saves) {
  expect(app.drive.files().map((file) => file.name)).toEqual(['a.png']);
  expect(trashed(app.drive)).toEqual([]);
  expect(app.drive.calls).not.toContain('trash');
  expect(app.messages()).toEqual([]);
}

describe('the answer to the save of a Loan payment is lost, and it is sent again', () => {
  it('a new one: the money once, one row for the photo', async () => {
    const app = await openWithLoan(world);
    const photo = await pickPhoto(app, true);

    await sentAgain(app, () => addLinked(app, [photo.id]));

    expect(await loanMoney(app)).toEqual(PAID);
    expect(await links(app.device)).toEqual(BOTH);
    expect(await removed(app.device)).toEqual([]);
    expectFileKept(app);
  });

  it('an edit with a photo and a removal: once, with one marker', async () => {
    const { app, stored } = await opened(world);
    const photo = await pickPhoto(app, true);

    await sentAgain(app, () => editLinked(app, stored, [photo.id]));

    expect(await loanMoney(app)).toEqual(CHANGED);
    expect(await links(app.device)).toEqual(REPLACED);
    expect(await removed(app.device)).toEqual(['at-old']);
    expectFileKept(app);
  });
});

describe('a Loan payment saved while its photo is still going up', () => {
  it('is stored at once, and the photo is linked once when it is up', async () => {
    const app = await openWithLoan(world);
    const photo = await pickPhoto(app, false);

    expect(await addLinked(app, [photo.id])).toBeNull();

    expect(app.stateOf(photo.id)).toBe('sending');
    expect(await loanMoney(app)).toEqual(PAID);
    expect(await links(app.device)).toEqual(OLD_ONLY);

    photo.release();
    await app.settled();

    expect(await loanMoney(app)).toEqual(PAID);
    expect(await links(app.device)).toEqual(BOTH);
    expectFileKept(app);
  });
});
