/** M5.5 build plan §6: Save pressed twice, or closed, opened and saved again, with one upload. */
import { afterEach, describe, expect, it } from 'vitest';

import { type EntryId, type MinorUnits, utcMillis } from '@/domain';

import type { SaveEntryInput } from '../hooks/use-entries';
import { getEntry } from '../repositories/entries-repository';

import { openSaves, type Saves } from './helpers/attachment-saves';
import {
  GROCERIES,
  groceries,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  removed,
  trashed,
} from './helpers/attachment-saves-rows';
import { EDITED, heldUpload, stored } from './helpers/attachment-saves-s1';
import { createWorld, tick } from './helpers/sync-devices';
import { storeOf } from './helpers/sync-uploads';

const world = createWorld();
afterEach(() => {
  world.end();
});

const LINKS = ['e1 a.png', NEIGHBOUR_LINK];

const SAVES = [
  {
    name: 'a new $45.00 Entry',
    prepare: () => Promise.resolve(null),
    save: (app: Saves, add: string[]) => app.saveNew(groceries(), { add }),
    input: (): Promise<SaveEntryInput> =>
      Promise.resolve({ entry: groceries(), learned: null, next: [], isNew: true }),
    money: [GROCERIES, NEIGHBOUR],
  },
  {
    name: 'an edit from $45.00 to $50.00',
    prepare: (app: Saves) => app.saveNew(groceries()),
    save: (app: Saves, add: string[]) =>
      app.saveEdit('e1', { amount: 5000 as MinorUnits }, { add }),
    input: async (app: Saves): Promise<SaveEntryInput> => {
      const before = await getEntry(app.device.database.client, 'e1' as EntryId);
      if (!before) throw new Error('no entry e1');
      const entry = { ...before, amount: 5000 as MinorUnits, updatedAt: utcMillis(Date.now()) };
      const seen = before.updatedAt;
      return { entry, learned: null, next: [], isNew: false, fields: ['amount'], seen };
    },
    money: [EDITED, NEIGHBOUR],
  },
];

async function expectOnce(app: Saves, money: string[]) {
  await app.settled();
  // A discard asks for the trash as soon as the upload leaves the list; 200 ms is ample.
  await tick(200);
  expect(await stored(app)).toEqual({ money, links: LINKS });
  expect(app.drive.files().map((file) => file.name)).toEqual(['a.png']);
  expect(trashed(app.drive)).toEqual([]);
  expect(app.drive.calls).not.toContain('trash');
  expect(await removed(app.device)).toEqual([]);
  expect(app.messages()).toEqual([]);
}

describe.each(SAVES)('$name with one photo, saved twice', ({ prepare, save, input, money }) => {
  it('pressed twice at once: one Entry, one row for the file', async () => {
    const app = await openSaves(world);
    await prepare(app);
    const receipt = await app.upload('a.png');

    const once = { ...(await input(app)), attachments: { add: [receipt], remove: [] } };
    // Both presses before either save has answered.
    await app.press((hooks) =>
      Promise.allSettled([hooks.save.mutateAsync(once), hooks.save.mutateAsync(once)]),
    );
    await app.storageBack();

    await expectOnce(app, money);
  });

  it('closed, opened and saved again while kept: one Entry, one row for the file', async () => {
    const app = await openSaves(world);
    await prepare(app);
    const receipt = await heldUpload(app, 'a.png');
    const works = app.device.disk.refuseWrites(/entry_attachments/);
    expect(String(await save(app, [receipt.id]))).toContain('Not saved yet');

    receipt.leave();
    storeOf(app.device).hold([receipt.id]);
    await save(app, [receipt.id]);
    works();
    await app.storageBack();

    await expectOnce(app, money);
  });
});
