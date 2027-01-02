/** M5.5 build plan §6: a late link that storage keeps goes after all other kept saves. */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { links, NEIGHBOUR_LINK, trashed, watchOrder } from './helpers/attachment-saves-rows';
import {
  entry,
  EVERYTHING,
  keptLateLink,
  LINK,
  openSaves,
  paid,
  pause,
  savedBeforeUpload,
  stored,
  withNeighbour,
} from './helpers/attachment-saves-s5';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

describe('a late link that storage keeps', () => {
  it('does not go before a save that stays refused while the rest is taken', async () => {
    const app = await openSaves(world, { seed: [createEntryStatement(entry('same', 100))] });
    const refusing = await keptLateLink(app);
    const order = await watchOrder(app.device);
    refusing(EVERYTHING);
    await app.saveNew(entry('a', 200));
    await app.saveEdit('same', { amount: entry('same', 6000).amount });
    expect(app.unsaved()).toBe(3);

    refusing(/INSERT INTO entries/i);
    await app.storageBack();
    await pause();

    expect(await order()).toEqual(['entry same again']);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
    expect(app.unsaved()).toBe(2);

    refusing(null);
    await app.storageBack();
    await app.settled();

    expect(await order()).toEqual([
      'entry same again',
      'entry a',
      'link late.png',
      'entry late again',
    ]);
    expect(await stored(app)).toEqual(
      withNeighbour(paid('a', 200), paid('late', 900), paid('same', 6000)),
    );
    expect(await links(app.device)).toEqual(['late late.png', NEIGHBOUR_LINK]);
    expect(trashed(app.drive)).toEqual([]);
  });

  it('and a second one behind it are linked after the saves, one at a time', async () => {
    const app = await openSaves(world);
    const first = await savedBeforeUpload(app, entry('x', 100), 'x.png');
    const second = app.pick('y.png');
    expect(await app.saveNew(entry('y', 200), { add: [second.id] })).toBeNull();
    const lift = app.device.disk.refuseWrites(LINK);
    first.finish();
    await waitFor(() => {
      expect([app.stateOf(first.id), app.stateOf(second.id)]).toEqual(['done', 'done']);
    });
    await pause();
    // The second link is not sent while the first one is kept.
    expect(app.unsaved()).toBe(1);

    const order = await watchOrder(app.device);
    lift();
    const back = app.device.disk.refuseWrites(EVERYTHING);
    await app.saveNew(entry('a', 300));
    await app.saveNew(entry('b', 400));
    back();
    await app.storageBack();
    await app.settled();

    const seen = await order();
    expect(seen.slice(0, 2)).toEqual(['entry a', 'entry b']);
    const pairs = [seen.slice(2, 4), seen.slice(4)].map(String).sort();
    expect(pairs).toEqual(['link x.png,entry x again', 'link y.png,entry y again']);
    expect(await stored(app)).toEqual(
      withNeighbour(paid('a', 300), paid('b', 400), paid('x', 100), paid('y', 200)),
    );
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK, 'x x.png', 'y y.png']);
    expect(trashed(app.drive)).toEqual([]);
  });
});
