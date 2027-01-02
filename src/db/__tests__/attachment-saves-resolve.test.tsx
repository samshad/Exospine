/** M5.5 build plan §6: Mark paid or Skip of a monthly bill from the open editor, with Attachments. */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { type EntryId, RESOLUTION_FIELDS } from '@/domain';

import { openSaves, type Saves } from './helpers/attachment-saves';
import { links, money, removed, trashed } from './helpers/attachment-saves-rows';
import {
  BILL,
  dues,
  linked,
  NEXT,
  OLD_RECEIPT,
  planOf,
  PRESSES,
  seedBill,
  stored,
  WAITING,
} from './helpers/attachment-saves-s3';
import { createWorld, tick } from './helpers/sync-devices';
import { amountOf } from './schedule-fixtures';

const world = createWorld();
afterEach(() => {
  world.end();
});

const open = () => openSaves(world, { seed: [seedBill, OLD_RECEIPT] });

/** No message, and no file went to the trash. */
function quiet(app: Saves) {
  expect(app.messages()).toEqual([]);
  expect(trashed(app.drive)).toEqual([]);
  expect(app.drive.calls).not.toContain('trash');
}

describe.each(PRESSES)('%s of the bill of 12.00', (_, action, after) => {
  const press = (app: Saves, add: string[], remove: string[] = []) =>
    app.resolve(planOf([BILL], action), 'e1', { add, remove });

  it('a finished photo: bill, next bill and photo in one write, none on the next one', async () => {
    const app = await open();
    const receipt = await app.upload('a.png');
    const writes = app.device.disk.writes();

    expect(await press(app, [receipt])).toBeNull();

    expect(app.device.disk.writes() - writes).toBe(1);
    expect(await money(app.device)).toEqual(stored(after));
    expect(await dues(app.device)).toEqual(['e1 2026-12-05', 'e1_n1 2027-01-05']);
    expect(await links(app.device)).toEqual(linked('e1 a.png', 'e1 old.pdf'));
    await app.settled();
    quiet(app);
  });

  it('a photo still going up: done at once, the photo linked later, once', async () => {
    const app = await open();
    const release = app.drive.hold('upload');
    const { id } = app.pick('a.png');
    await waitFor(() => {
      expect(app.stateOf(id)).toBe('sending');
    });

    expect(await press(app, [id])).toBeNull();

    expect(await money(app.device)).toEqual(stored(after));
    expect(await links(app.device)).toEqual(linked('e1 old.pdf'));

    release();
    await app.settled();

    expect(await money(app.device)).toEqual(stored(after));
    expect(await links(app.device)).toEqual(linked('e1 a.png', 'e1 old.pdf'));
    quiet(app);
  });

  it('a receipt removed in the same write: gone, with one Delete Marker', async () => {
    const app = await open();
    const writes = app.device.disk.writes();

    expect(await press(app, [], ['at-old'])).toBeNull();

    expect(app.device.disk.writes() - writes).toBe(1);
    expect(await money(app.device)).toEqual(stored(after));
    expect(await links(app.device)).toEqual(linked());
    expect(await removed(app.device)).toEqual(['at-old']);
    await app.settled();
    // A trash request would follow the write at once; 200 ms is ample.
    await tick(200);
    quiet(app);
  });

  it('kept by storage, then sent: all together, once, with one next bill', async () => {
    const app = await open();
    const receipt = await app.upload('a.png');
    const works = app.device.disk.refuseWrites(/entries/i);

    expect(String(await press(app, [receipt], ['at-old']))).toContain('Not saved yet');

    expect(await money(app.device)).toEqual(stored([WAITING]));
    expect(await links(app.device)).toEqual(linked('e1 old.pdf'));
    expect(await removed(app.device)).toEqual([]);
    expect(app.unsaved()).toBe(1);

    works();
    await app.storageBack();
    await app.settled();

    expect(await money(app.device)).toEqual(stored(after));
    expect(await links(app.device)).toEqual(linked('e1 a.png'));
    expect(await removed(app.device)).toEqual(['at-old']);
    quiet(app);
  });

  it('the answer is lost and it is sent again: one bill, one next, one row', async () => {
    const app = await open();
    const receipt = await app.upload('a.png');
    app.device.disk.failWrite({ done: true, matching: /entries/i });

    expect(await press(app, [receipt])).not.toBeNull();
    // Stored already: only the answer is missing.
    expect(await money(app.device)).toEqual(stored(after));

    await app.storageBack();
    await app.settled();

    expect(await money(app.device)).toEqual(stored(after));
    expect(await links(app.device)).toEqual(linked('e1 a.png', 'e1 old.pdf'));
    quiet(app);
  });
});

describe('Mark paid of the bill of 12.00 with 15.00 typed in the editor', () => {
  it('pays 15.00, leaves 12.00 on the next one, and links the photo once', async () => {
    const app = await open();
    const receipt = await app.upload('a.png');

    const error = await app.press(({ resolve }) =>
      resolve.mutateAsync({
        plans: [planOf([BILL], 'pay', amountOf(1500))],
        fields: [...RESOLUTION_FIELDS, 'amount'],
        attachments: { add: [receipt], remove: [], entryId: 'e1' as EntryId },
      }),
    );

    expect(error).toBeNull();
    await app.settled();
    expect(await money(app.device)).toEqual(
      stored(['e1 posted 1500 outflow default 2026-12-10 -', NEXT]),
    );
    expect(await links(app.device)).toEqual(linked('e1 a.png', 'e1 old.pdf'));
    quiet(app);
  });
});
