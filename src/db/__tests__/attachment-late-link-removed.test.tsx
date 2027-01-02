/**
 * M5.5 build plan §6: an upload is settled when its row or its Delete Marker is there. A row that
 * was removed before the app could read that is not linked again, and its file is not trashed.
 */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { openSaves } from './helpers/attachment-saves';
import {
  GROCERIES,
  groceries,
  links,
  money,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  removed,
  trashed,
  watchOrder,
} from './helpers/attachment-saves-rows';
import { breakReadsFromWrite } from './helpers/attachment-saves-r2';
import { pickHeld } from './helpers/attachment-saves-s4';
import { attachmentsOn } from './helpers/sync-attachments';
import { createWorld, tick } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** $45.00 saved while its photo goes up; the late link lands, and the read after it fails. */
async function linkedButNotSettled() {
  const app = await openSaves(world);
  const order = await watchOrder(app.device);
  const { ids, release } = await pickHeld(app, 'a.png');
  expect(await app.saveNew(groceries(), { add: ids })).toBeNull();
  const reads = breakReadsFromWrite(app);
  release();
  await waitFor(() => {
    expect(reads.failed()).toBeGreaterThan(0);
  });
  expect(await order()).toEqual(['entry e1', 'link a.png', 'entry e1 again']);
  return { app, order, reads, id: ids[0] ?? '' };
}

describe('a late link whose upload is not settled yet', () => {
  it('stays linked once when reads work again', async () => {
    const { app, order, reads } = await linkedButNotSettled();

    reads.repair();
    await app.settled();
    await tick(500);

    expect(await order()).toEqual(['entry e1', 'link a.png', 'entry e1 again']);
    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
  }, 20_000);

  it('removed meanwhile, is not linked again, says nothing and keeps its file', async () => {
    const { app, order, reads, id } = await linkedButNotSettled();

    // The id of the linked row, read while reads work for a moment.
    reads.repair();
    const linked = (await attachmentsOn(app.device)).find((row) => row.entry_id === 'e1');
    const attachment = String(linked?.id);
    const again = breakReadsFromWrite(app);
    expect(await app.saveEdit('e1', { title: 'Food' }, { remove: [attachment] })).toBeNull();
    // The upload is still in the store when its row and marker are as the removal left them.
    expect(app.stateOf(id)).toBe('done');

    again.repair();
    await app.settled();
    await tick(500);

    expect((await order()).filter((line) => line.startsWith('link'))).toEqual(['link a.png']);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
    expect(await removed(app.device)).toEqual([attachment]);
    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
    expect(app.drive.calls).not.toContain('trash');
  }, 20_000);
});
