/**
 * M5.5 build plan §6, "Money-write cases": $45 is saved, and its photo cannot be added after all.
 * The Entry is kept as it is, the person reads why, and the file goes to Drive's trash.
 */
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
} from './helpers/attachment-saves-rows';
import {
  deleteSaved,
  FAILED_TEXT,
  FATES,
  meetFate,
  REFUSED_FATES,
} from './helpers/attachment-saves-s4';
import { entriesOn } from './helpers/sync-attachments';
import { createWorld, tick } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** The links without those that the case "holds 50 already" puts there itself. */
const ownLinks = async (...args: Parameters<typeof links>) =>
  (await links(...args)).filter((line) => !/^e1 f\d+\.png$/.test(line));

describe.each(FATES)('$45.00 saved, then $fate', (fate) => {
  it.each([{ files: ['a.png'] }, { files: ['a.png', 'b.png', 'c.png'] }])(
    'one message for each of $files, no row, the Entry untouched',
    async ({ files }) => {
      const app = await openSaves(world);

      const before = await meetFate(app, fate, files);

      expect(app.messages()).toEqual(files.map(() => fate.message));
      expect(await entriesOn(app.device)).toEqual(before);
      expect(await money(app.device)).toEqual([...fate.stored, NEIGHBOUR]);
      expect(await ownLinks(app.device)).toEqual([NEIGHBOUR_LINK]);
    },
  );
});

describe.each(REFUSED_FATES)('$45.00 saved, and $fate', (fate) => {
  it.each([{ files: ['a.png'] }, { files: ['a.png', 'b.png', 'c.png'] }])(
    'one message for each of $files, no file in Drive, the Entry untouched',
    async ({ files }) => {
      const app = await openSaves(world);

      const before = await meetFate(app, fate, files);

      expect(app.messages()).toEqual(files.map(() => fate.message));
      expect(await entriesOn(app.device)).toEqual(before);
      expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
      expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
      expect(await removed(app.device)).toEqual([]);
      expect(app.drive.files()).toEqual([]);
      expect(trashed(app.drive)).toEqual([]);
    },
  );
});

describe('after the message', () => {
  it('Undo of the delete brings the Entry back without the photo', async () => {
    const app = await openSaves(world);
    const release = app.drive.hold('upload');
    const { id } = app.pick('a.png');
    expect(await app.saveNew(groceries(), { add: [id] })).toBeNull();
    const undo = await deleteSaved(app);
    release();
    await app.settled();
    expect(await money(app.device)).toEqual([NEIGHBOUR]);

    await undo();
    // Long enough for a late link to be written, which takes a few milliseconds here.
    await tick(500);

    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
  });

  it('each message stays until it is dismissed, and only that one goes', async () => {
    const app = await openSaves(world);
    const release = app.drive.hold('upload');
    const ids = [app.pick('a.png').id, app.pick('b.png').id];
    expect(await app.saveNew(groceries(), { add: ids })).toBeNull();
    app.drive.loseAnswer('upload');
    app.drive.loseAnswer('upload');
    release();
    await app.settled();
    // Longer than a toast is shown.
    await tick(6000);
    expect(app.messages()).toEqual([FAILED_TEXT, FAILED_TEXT]);
    const [first = '', second = ''] = app.messageIds();
    expect(first).not.toBe(second);

    app.dismiss(first);

    expect(app.messageIds()).toEqual([second]);
    expect(app.messages()).toEqual([FAILED_TEXT]);
    expect(await money(app.device)).toEqual([GROCERIES, NEIGHBOUR]);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
  }, 20_000);
});
