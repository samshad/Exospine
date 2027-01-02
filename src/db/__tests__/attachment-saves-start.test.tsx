/** M5.5 build plan §6, the first two rows of "Money-write cases": $45 saved with a photo. */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  GROCERIES,
  groceries,
  links,
  money,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  trashed,
  watchOrder,
} from './helpers/attachment-saves-rows';
import { openSaves } from './helpers/attachment-saves';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

describe('$45.00 saved with a photo', () => {
  it('already up: the Entry and its photo are stored by one write', async () => {
    const app = await openSaves(world);
    const receipt = await app.upload('a.png');
    const writes = app.device.disk.writes();

    expect(await app.saveNew(groceries(), { add: [receipt] })).toBeNull();

    expect(app.device.disk.writes() - writes).toBe(1);
    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
    await app.settled();
    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
  });

  it('still going up: the Entry is stored at once, and the photo follows by itself', async () => {
    const app = await openSaves(world);
    const order = await watchOrder(app.device);
    const release = app.drive.hold('upload');
    const { id } = app.pick('a.png');
    await waitFor(() => {
      expect(app.stateOf(id)).toBe('sending');
    });

    expect(await app.saveNew(groceries(), { add: [id] })).toBeNull();

    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);

    release();
    await app.settled();

    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
    expect(await order()).toEqual(['entry e1', 'link a.png', 'entry e1 again']);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
  });

  it('refused by storage for a while: both land together, once', async () => {
    const app = await openSaves(world);
    const receipt = await app.upload('a.png');
    const works = app.device.disk.refuseWrites(/INSERT INTO entries/i);

    expect(String(await app.saveNew(groceries(), { add: [receipt] }))).toContain('Not saved yet');

    expect(await money(app.device)).toEqual([NEIGHBOUR]);
    expect(app.unsaved()).toBe(1);

    works();
    await app.storageBack();
    await app.settled();

    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
  });
});
