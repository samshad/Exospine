/** M5.5 build plan §6 with an Entry: no `attachments`, an edit with a photo, a removal alone. */
import { afterEach, describe, expect, it } from 'vitest';

import type { MinorUnits } from '@/domain';

import { openSaves } from './helpers/attachment-saves';
import {
  GROCERIES,
  groceries,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  removed,
} from './helpers/attachment-saves-rows';
import { attachmentId, EDITED, powerSwitch, stored } from './helpers/attachment-saves-s1';
import { entriesOn } from './helpers/sync-attachments';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** Every column but the two that an edit of the amount changes. */
const otherColumns = (rows: Awaited<ReturnType<typeof entriesOn>>) =>
  rows.map((row) => ({ ...row, amount: null, updated_at: null }));

describe.each([
  ['no `attachments` field', undefined],
  ['nothing to add or remove', {}],
])('$45.00 saved with %s', (_name, attachments) => {
  it('new: one write, the Entry alone, Drive is not asked', async () => {
    const app = await openSaves(world);
    const { seen } = await powerSwitch(app);
    const writes = seen.length;

    expect(await app.saveNew(groceries({ note: 'milk' }), attachments)).toBeNull();

    expect(seen.length - writes).toBe(1);
    expect(await stored(app)).toEqual({
      money: [GROCERIES, NEIGHBOUR],
      links: [NEIGHBOUR_LINK],
    });
    expect((await entriesOn(app.device))[0]).toMatchObject({ note: 'milk', updated_at: 2000 });
    expect(app.drive.calls).toEqual([]);
  });

  it('edit to $50.00: one write, only the amount changes, nothing is linked', async () => {
    const app = await openSaves(world);
    const { seen } = await powerSwitch(app);
    await app.saveNew(groceries({ note: 'milk' }));
    const before = await entriesOn(app.device);
    const writes = seen.length;

    expect(await app.saveEdit('e1', { amount: 5000 as MinorUnits }, attachments)).toBeNull();

    expect(seen.length - writes).toBe(1);
    expect(await stored(app)).toEqual({ money: [EDITED, NEIGHBOUR], links: [NEIGHBOUR_LINK] });
    expect(otherColumns(await entriesOn(app.device))).toEqual(otherColumns(before));
    expect(app.drive.calls).toEqual([]);
  });
});

describe('an edit with Attachments', () => {
  it('a finished photo and a new amount are one write; every other field stays', async () => {
    const app = await openSaves(world);
    const { seen } = await powerSwitch(app);
    await app.saveNew(groceries({ note: 'milk' }));
    const receipt = await app.upload('a.png');
    const before = await entriesOn(app.device);
    const writes = seen.length;

    expect(await app.saveEdit('e1', { amount: 5000 as MinorUnits }, { add: [receipt] })).toBeNull();

    expect(seen.length - writes).toBe(1);
    expect(await stored(app)).toEqual({
      money: [EDITED, NEIGHBOUR],
      links: ['e1 a.png', NEIGHBOUR_LINK],
    });
    expect(otherColumns(await entriesOn(app.device))).toEqual(otherColumns(before));
    await app.settled();
    expect(app.messages()).toEqual([]);
  });

  it('a removal with the same amount as stored: the photo goes, the $45.00 stays', async () => {
    const app = await openSaves(world);
    await app.saveNew(groceries(), { add: [await app.upload('a.png')] });
    await app.settled();
    const id = await attachmentId(app, 'a.png');

    expect(await app.saveEdit('e1', { amount: 4500 as MinorUnits }, { remove: [id] })).toBeNull();

    expect(await stored(app)).toEqual({ money: [GROCERIES, NEIGHBOUR], links: [NEIGHBOUR_LINK] });
    expect(await removed(app.device)).toEqual([id]);
  });
});
