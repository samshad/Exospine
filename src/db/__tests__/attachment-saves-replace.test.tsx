/** M5.5 build plan §6: Clear, Restore and a Reload while a saved Entry's photo is not yet linked. */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { openSaves, type Saves } from './helpers/attachment-saves';
import {
  GROCERIES,
  groceries,
  links,
  money,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
} from './helpers/attachment-saves-rows';
import {
  holdReplace,
  later,
  nothingTrashed,
  pickHeld,
  REPLACES,
} from './helpers/attachment-saves-s6';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const NOT_ADDED = 'Saved. The attachment could not be added.';

/** $45.00 saved with `a.png`, whose upload has finished or not; no link is made yet. */
async function savedUnlinked(app: Saves, finished: boolean) {
  const photo = await pickHeld(app, 'a.png');
  expect(await app.saveNew(groceries(), { add: [photo.id] })).toBeNull();
  if (finished) {
    photo.arrive();
    await waitFor(() => {
      expect(app.stateOf(photo.id)).toBe('done');
    });
  }
  photo.leave();
  return photo;
}

async function unchanged(app: Saves) {
  expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
  expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
}

const PHOTOS = [
  ['still going up', false],
  ['already up', true],
] as const;

describe.each(REPLACES)('$name while the photo of $45.00 is not yet linked', (replace) => {
  it('lands with the photo going up: no message, link or trash, then or later', async () => {
    const app = await openSaves(world);
    const press = await replace.prepare(app);
    const photo = await savedUnlinked(app, false);

    expect(await press()).toBe(true);
    photo.arrive();
    await later();

    const rows = replace.after.money ? [NEIGHBOUR] : [];
    const own = replace.after.money ? [NEIGHBOUR_LINK] : [];
    expect(await money(app.device)).toEqual(rows);
    expect(await links(app.device)).toEqual(own);
    expect(app.messages()).toEqual([]);
    nothingTrashed(app);

    await app.device.restart({ connect: false });
    app.remount();
    await later();

    expect(await money(app.device)).toEqual(rows);
    expect(await links(app.device)).toEqual(own);
    expect(app.messages()).toEqual([]);
    nothingTrashed(app);
  }, 20_000);

  // No late link is mounted until the write is under way, so a finished photo is not yet linked.
  it.each(PHOTOS)(
    'is held, then fails, photo %s: nothing meanwhile; the Entry as before',
    async (_, finished) => {
      const app = await openSaves(world, { lateLink: false });
      const press = await replace.prepare(app);
      const photo = await savedUnlinked(app, finished);
      const write = holdReplace(app, true);

      const landed = press();
      await write.reached();
      app.mountLateLink();
      photo.arrive();
      await later();

      await unchanged(app);
      nothingTrashed(app);

      write.end();
      expect(await landed).toBe(false);
      await app.settled();
      // A trash request can be sent after the app has settled.
      await later();

      expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
      expect(await links(app.device)).toEqual(
        finished ? ['e1 a.png', NEIGHBOUR_LINK] : [NEIGHBOUR_LINK],
      );
      expect(app.messages()).toEqual(finished ? [] : [NOT_ADDED]);
      nothingTrashed(app);
    },
    20_000,
  );

  it('is held, then lands, with a finished photo: never linked, never trashed', async () => {
    const app = await openSaves(world, { lateLink: false });
    const press = await replace.prepare(app);
    await savedUnlinked(app, true);
    const write = holdReplace(app, false);

    const landed = press();
    await write.reached();
    app.mountLateLink();
    await later();

    await unchanged(app);
    nothingTrashed(app);

    write.end();
    expect(await landed).toBe(true);
    await later();

    expect(await money(app.device)).toEqual(replace.after.money ? [NEIGHBOUR] : []);
    expect(await links(app.device)).toEqual(replace.after.money ? [NEIGHBOUR_LINK] : []);
    expect(app.messages()).toEqual([]);
    nothingTrashed(app);
  }, 20_000);
});

it('the twin of the held write: with no press the finished photo is linked once mounted', async () => {
  const app = await openSaves(world, { lateLink: false });
  await savedUnlinked(app, true);
  await unchanged(app);

  app.mountLateLink();
  await app.settled();

  expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
  expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
});

it('Reload during the upload after Save: the Entry once, without the photo, no message', async () => {
  const app = await openSaves(world);
  // Never released: a Reload ends the request of the old page.
  await savedUnlinked(app, false);

  await app.device.restart();
  app.remount();
  await later();
  await world.settle();

  await unchanged(app);
  expect(app.messages()).toEqual([]);
  expect(app.unsaved()).toBe(0);
  nothingTrashed(app);
}, 20_000);
