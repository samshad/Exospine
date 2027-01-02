/** M5.5 build plan §6: what the late link of a photo changes, and what it leaves alone. */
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
  removed,
  trashed,
  watchOrder,
} from './helpers/attachment-saves-rows';
import { pickHeld } from './helpers/attachment-saves-s4';
import { attachmentsOn, entriesOn } from './helpers/sync-attachments';
import { createWorld, tick } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const rowOf = async (app: Saves, id: string) => {
  const row = (await entriesOn(app.device)).find((one) => one.id === id);
  if (!row) throw new Error(`no entry ${id}`);
  return row;
};

describe('the late link of a photo', () => {
  it('changes nothing on the Entry but its updatedAt, once', async () => {
    const app = await openSaves(world);
    const order = await watchOrder(app.device);
    const { ids, release } = await pickHeld(app, 'a.png');
    expect(await app.saveNew(groceries(), { add: ids })).toBeNull();
    const before = await rowOf(app, 'e1');

    release();
    await app.settled();
    await tick(500);

    const after = await rowOf(app, 'e1');
    expect(after).toEqual({ ...before, updated_at: after.updated_at });
    expect(Number(after.updated_at)).toBeGreaterThan(Number(before.updated_at));
    expect(await order()).toEqual(['entry e1', 'link a.png', 'entry e1 again']);
    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
  });

  it('of two photos links each once', async () => {
    const app = await openSaves(world);
    const order = await watchOrder(app.device);
    const { ids, release } = await pickHeld(app, 'a.png', 'b.png');
    expect(await app.saveNew(groceries(), { add: ids })).toBeNull();
    const before = await rowOf(app, 'e1');

    release();
    await app.settled();
    await tick(500);

    expect(await links(app.device)).toEqual(['e1 a.png', 'e1 b.png', NEIGHBOUR_LINK]);
    expect((await order()).filter((line) => line.startsWith('link')).sort()).toEqual([
      'link a.png',
      'link b.png',
    ]);
    const after = await rowOf(app, 'e1');
    expect(after).toEqual({ ...before, updated_at: after.updated_at });
    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
  });

  it('does not come back after an edit removed the Attachment, and its file stays', async () => {
    const app = await openSaves(world);
    const { ids, release } = await pickHeld(app, 'a.png');
    expect(await app.saveNew(groceries(), { add: ids })).toBeNull();
    release();
    await app.settled();
    const linked = (await attachmentsOn(app.device)).find((row) => row.entry_id === 'e1');
    const attachment = String(linked?.id);

    expect(await app.saveEdit('e1', { title: 'Food' }, { remove: [attachment] })).toBeNull();
    app.remount();
    await tick(500);

    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
    expect(await removed(app.device)).toEqual([attachment]);
    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
    expect(app.drive.calls).not.toContain('trash');
    expect(app.messages()).toEqual([]);
  });

  it('waits until useLateLink is mounted', async () => {
    const app = await openSaves(world, { lateLink: false });
    const { ids, release } = await pickHeld(app, 'a.png');
    expect(await app.saveNew(groceries(), { add: ids })).toBeNull();
    release();
    await waitFor(() => {
      expect(app.stateOf(ids[0] ?? '')).toBe('done');
    });
    // Longer than the 2 s after which an upload that nobody wants is discarded.
    await tick(2500);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
    expect(app.drive.calls).not.toContain('trash');

    app.mountLateLink();
    await app.settled();

    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
  });
});
