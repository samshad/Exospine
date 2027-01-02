/**
 * Mark paid from the open editor with a new photo and a removed receipt, held back by an edit (QA
 * facts R2-1, 8): nothing is linked or removed, the photo is back on the form, and the next press
 * links it once. The bill is 45.00 monthly, due 5 Dec; today is 10 Dec.
 */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { EntryId } from '@/domain';

import { storeOf } from './helpers/sync-uploads';
import { links, NEIGHBOUR_LINK, removed, trashed } from './helpers/attachment-saves-rows';
import { pause, stored, withNeighbour } from './helpers/attachment-saves-s5';
import { storedAttachment } from './helpers/attachments';
import {
  changed,
  inputOf,
  line,
  openPress,
  pressed,
  pressHeld,
  TODAY,
} from './helpers/resolve-beside-press';
import { createWorld } from './helpers/sync-devices';
import { eid } from './schedule-fixtures';

const world = createWorld();
afterEach(() => {
  world.end();
});

const OLD = storedAttachment({
  id: 'at-old',
  entryId: eid('e1'),
  driveFileId: 'drive-file-old',
  fileName: 'old.pdf',
});

/** The bill with its old receipt, and a photo that is up and held by the editor. */
async function editorWithPhoto() {
  const setup = await openPress(world, [OLD]);
  const photo = await setup.app.upload('a.png');
  const press = async () => ({
    ...(await inputOf(setup.app, 'pay')),
    attachments: { add: [photo], remove: ['at-old'], entryId: 'e1' as EntryId },
  });
  const owner = () =>
    storeOf(setup.app.device)
      .getUploads()
      .find((one) => one.id === photo)?.owner.kind;
  return { setup, app: setup.app, press, owner };
}

const paidOnce = (amount: number) =>
  withNeighbour(
    line('e1', 'posted', amount, TODAY),
    line('e1_n1', 'scheduled', amount, '2027-01-05'),
  );

describe('Mark paid with a new photo and a removed receipt', () => {
  it('held back: nothing linked or removed, the photo back on the form; one more press does both once', async () => {
    const { setup, app, press, owner } = await editorWithPhoto();

    const first = await pressHeld(setup, await press(), (elsewhere) =>
      elsewhere(changed('e1', 'amount = 5000')),
    );

    expect(first.error).toBeInstanceOf(Error);
    // Longer than an upload that nobody holds lives (2 s): this one is the editor's again.
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(first.writes()).toBe(1);
    expect(owner()).toBe('editor');
    expect(await stored(app)).toEqual(withNeighbour(line('e1', 'scheduled', 5000, '2026-12-05')));
    expect(await links(app.device)).toEqual(['e1 old.pdf', NEIGHBOUR_LINK]);
    expect(await removed(app.device)).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);

    const second = await pressed(setup, await press());

    expect(second.error).toBeNull();
    await app.settled();
    await pause();
    expect(await stored(app)).toEqual(paidOnce(5000));
    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
    expect(await removed(app.device)).toEqual(['at-old']);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
    expect(app.drive.calls).not.toContain('trash');
  }, 20_000);

  it('nothing between (twin): the first press links the photo and removes the receipt', async () => {
    const { setup, app, press, owner } = await editorWithPhoto();

    const { answer, error } = await pressHeld(setup, await press(), () => Promise.resolve(), []);

    expect(error).toBeNull();
    expect(Object.keys(answer ?? {})).not.toContain('heldBack');
    await waitFor(() => {
      expect(owner()).toBeUndefined();
    });
    expect(await stored(app)).toEqual(paidOnce(4500));
    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
    expect(await removed(app.device)).toEqual(['at-old']);
  });
});
