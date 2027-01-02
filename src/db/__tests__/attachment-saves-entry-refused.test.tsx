/** M5.5 build plan §6: the save of an Entry with a photo is refused for good. */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { openSaves } from './helpers/attachment-saves';
import {
  groceries,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  SAVINGS,
  trashed,
} from './helpers/attachment-saves-rows';
import {
  bringSavingsBack,
  deleteSavingsBeforeRetry,
  heldUpload,
  stored,
} from './helpers/attachment-saves-s1';
import { createWorld, tick } from './helpers/sync-devices';
import { storeOf } from './helpers/sync-uploads';

const world = createWorld();
afterEach(() => {
  world.end();
});

const NOTHING = { money: [NEIGHBOUR], links: [NEIGHBOUR_LINK] };
const fromSavings = () => groceries({ accountId: SAVINGS });

/** $45.00 from Savings with a photo: kept by storage, and Savings is deleted before the retry. */
async function refusedForGood(beforeRetry: (leave: () => void) => void) {
  const app = await openSaves(world);
  const receipt = await heldUpload(app, 'a.png');
  const works = app.device.disk.refuseWrites(/INSERT INTO entries/i);
  expect(String(await app.saveNew(fromSavings(), { add: [receipt.id] }))).toContain(
    'Not saved yet',
  );
  beforeRetry(receipt.leave);
  works();
  deleteSavingsBeforeRetry(app);
  await app.storageBack();
  await waitFor(() => {
    expect(app.unsaved()).toBe(0);
  });
  expect(app.device.disk.happened()).toBe(true);
  return { app, id: receipt.id };
}

describe('the Account was deleted before the retry', () => {
  it('editor open: nothing stored, the photo is on the form again and saves once', async () => {
    const { app, id } = await refusedForGood(() => undefined);

    await waitFor(() => {
      expect(storeOf(app.device).isClaimed(id)).toBe(false);
    });
    // Longer than the 2 s after which a photo that no editor holds is discarded.
    await tick(2500);
    expect(await stored(app)).toEqual(NOTHING);
    expect(app.stateOf(id)).toBe('done');
    expect(app.drive.calls).not.toContain('trash');

    await bringSavingsBack(app);
    expect(await app.saveNew(fromSavings(), { add: [id] })).toBeNull();
    await app.settled();

    expect(await stored(app)).toEqual({
      money: ['e1 posted 4500 outflow sav 2026-12-05 -', NEIGHBOUR],
      links: ['e1 a.png', NEIGHBOUR_LINK],
    });
    expect(trashed(app.drive)).toEqual([]);
  });

  it('editor left: nothing stored, and after 2 s the file is in the trash', async () => {
    const { app } = await refusedForGood((leave) => {
      leave();
    });
    expect(trashed(app.drive)).toEqual([]);

    await waitFor(
      () => {
        expect(trashed(app.drive)).toEqual(['a.png']);
      },
      { timeout: 5000 },
    );
    expect(await stored(app)).toEqual(NOTHING);
    await app.settled();
  });
});
