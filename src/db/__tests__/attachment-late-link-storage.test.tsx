/**
 * M5.5 build plan §6: storage that refuses, or loses an answer, around the late link, and a file
 * that waits for the trash while another save is not through.
 */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { EntryId, MinorUnits } from '@/domain';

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
import { deleteSaved, FAILED_TEXT, pickHeld } from './helpers/attachment-saves-s4';
import { later } from './helpers/attachment-saves-s6';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** Saves $45.00 while its photo goes up. */
async function saveHeld(app: Saves) {
  const { ids, release } = await pickHeld(app, 'a.png');
  expect(await app.saveNew(groceries(), { add: ids })).toBeNull();
  return release;
}

const becomesUnsaved = (app: Saves, count: number) =>
  waitFor(() => {
    expect(app.unsaved()).toBe(count);
  });

/** The errors that writes of this Device gave. It starts the app again, so call it before a save. */
async function failedWrites(app: Saves) {
  const { disk } = app.device;
  const wrap = disk.wrap.bind(disk);
  const errors: string[] = [];
  disk.wrap = (client, life) => {
    const wrapped = wrap(client, life);
    return {
      ...wrapped,
      transaction: (statements, options) =>
        wrapped.transaction(statements, options).catch((reason: unknown) => {
          errors.push((reason as Error).message);
          throw reason;
        }),
    };
  };
  await app.device.restart();
  app.remount();
  return errors;
}

describe('the late link', () => {
  it('refused by storage is kept, and links once when storage is back', async () => {
    const app = await openSaves(world);
    const release = await saveHeld(app);
    const works = app.device.disk.refuseWrites(/entry_attachments/i);

    release();
    await becomesUnsaved(app, 1);
    // Long enough for a wrong trash request to be sent.
    await later();

    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
    expect(app.drive.calls).not.toContain('trash');

    works();
    await app.storageBack();
    await app.settled();
    // A trash request can be sent after the app has settled.
    await later();

    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
    expect(app.drive.calls).not.toContain('trash');
    expect(app.messages()).toEqual([]);
  }, 20_000);

  it('whose answer is lost leaves one row and says nothing', async () => {
    const app = await openSaves(world);
    const lost = await failedWrites(app);
    const release = await saveHeld(app);
    const order = await watchOrder(app.device);
    app.device.disk.failWrite({ done: true, matching: /entry_attachments/i });
    const writes = app.device.disk.writes();

    release();
    // The write was done, but the app was told that it was not.
    await waitFor(() => {
      expect(lost).toEqual(['write failed (test)']);
    });
    await app.storageBack();
    await app.settled();
    await later();

    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
    expect(await removed(app.device)).toEqual([]);
    expect(app.drive.calls).not.toContain('trash');
    expect(app.messages()).toEqual([]);
    // Sent again, and the Entry was made newer once.
    expect(app.device.disk.writes() - writes).toBeGreaterThan(1);
    expect(await order()).toEqual(['link a.png', 'entry e1 again']);
  }, 20_000);
});

const OTHER_SAVE = 'e2 posted 999 outflow default 2026-12-05 -';

describe('a file for the trash while another save is kept', () => {
  it.each([
    {
      why: 'its Entry was deleted',
      fails: false,
      text: 'The attachment was not added, because the entry was deleted.',
      stored: [OTHER_SAVE],
    },
    { why: 'its upload failed', fails: true, text: FAILED_TEXT, stored: [GROCERIES, OTHER_SAVE] },
  ])(
    'stays until that save is through: $why',
    async ({ fails, text, stored }) => {
      const app = await openSaves(world);
      const release = await saveHeld(app);
      if (fails) app.drive.loseAnswer('upload');
      else await deleteSaved(app);
      const works = app.device.disk.refuseWrites(/INSERT INTO entries/i);
      const other = groceries({ id: 'e2' as EntryId, amount: 999 as MinorUnits });
      expect(String(await app.saveNew(other))).toContain('Not saved yet');

      release();
      // Long enough for the upload to end and for a wrong trash request to be sent.
      await later();

      expect(app.drive.calls).not.toContain('trash');

      works();
      await app.storageBack();
      await app.settled();

      await waitFor(() => {
        expect(trashed(app.drive)).toEqual(['a.png']);
      });
      expect(app.messages()).toEqual([text]);
      expect(await money(app.device)).toEqual([...stored, NEIGHBOUR].sort());
      expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
    },
    20_000,
  );
});
