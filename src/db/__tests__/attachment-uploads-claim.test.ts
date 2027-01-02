// @vitest-environment node
/** Plan §5, the table of owners: a save that names an upload keeps it. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MinorUnits } from '@/domain';

import { addOne, files, ownerOf, RENT, settle, until } from './attachment-uploads-owners-setup';
import { entriesOn } from './helpers/sync-attachments';
import { entryStatement } from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';
import { listed, storeOf, untilListed, uploadDevice } from './helpers/sync-uploads';

const world = createWorld();
afterEach(() => {
  vi.useRealTimers();
  world.end();
});

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** A stored file that no form holds, picked when the clock of the 2 s already stands still. */
async function pickedAndDone() {
  const { device, drive } = await uploadDevice(world);
  vi.useFakeTimers();
  const id = addOne(device, 'a.png');
  await untilListed(device, ['a.png done']);
  return { device, drive, id };
}

const claim = (device: Device, id: string) => storeOf(device).claim([id], RENT);

describe('a save names it', () => {
  it.each([
    { claimed: true, shows: ['a.png done'], left: 'a.png' },
    { claimed: false, shows: [], left: 'a.png trashed' },
  ])('claimed $claimed: after Discard the file is "$left"', async (row) => {
    const { device, drive, id } = await pickedAndDone();
    if (row.claimed) claim(device, id);

    storeOf(device).discard(id);
    await settle();

    expect(listed(device)).toEqual(row.shows);
    expect(files(drive)).toEqual([row.left]);
  });

  it.each([
    { claimed: true, shows: ['a.png done'], left: 'a.png' },
    { claimed: false, shows: [], left: 'a.png trashed' },
  ])('claimed $claimed: after 2 s with no form the file is "$left"', async (row) => {
    const { device, drive, id } = await pickedAndDone();
    if (row.claimed) claim(device, id);

    await pass(60_000);
    await settle();

    expect(listed(device)).toEqual(row.shows);
    expect(files(drive)).toEqual([row.left]);
  });

  it('a claim while it still sends does not stop it', async () => {
    const { device, drive } = await uploadDevice(world);
    vi.useFakeTimers();
    const release = drive.hold('upload');
    const id = addOne(device, 'a.png');
    await untilListed(device, ['a.png sending']);

    claim(device, id);
    storeOf(device).discard(id);
    await pass(60_000);
    release();

    await untilListed(device, ['a.png done']);
    expect(ownerOf(device, id)).toEqual({ kind: 'saving', entryId: 'rent' });
    expect(files(drive)).toEqual(['a.png']);
  });
});

type Answer = 'landed' | 'refused';
const SAVING = { kind: 'saving', entryId: 'rent' };
const ENTRY = { kind: 'entry', entryId: 'rent' };
const EDITOR = { kind: 'editor' };

describe('the save landed or was refused', () => {
  it.each<{ answers: Answer[]; owners: object[] }>([
    { answers: ['landed'], owners: [ENTRY] },
    { answers: ['refused'], owners: [EDITOR] },
    { answers: ['landed', 'refused'], owners: [ENTRY, ENTRY] },
    { answers: ['refused', 'landed'], owners: [SAVING, ENTRY] },
    { answers: ['refused', 'refused'], owners: [SAVING, EDITOR] },
  ])('$answers: the owner after each answer', async ({ answers, owners }) => {
    const { device, id } = await pickedAndDone();
    const saves = answers.map(() => claim(device, id));
    expect(ownerOf(device, id)).toEqual(SAVING);

    const seen = answers.map((answer, i) => {
      saves[i]?.[answer]();
      return ownerOf(device, id);
    });

    expect(seen).toEqual(owners);
  });

  it.each<{ answers: Answer[]; left: string }>([
    { answers: ['refused'], left: 'a.png trashed' },
    { answers: ['refused', 'refused'], left: 'a.png trashed' },
    { answers: ['landed'], left: 'a.png' },
    { answers: ['landed', 'refused'], left: 'a.png' },
    { answers: ['refused', 'landed'], left: 'a.png' },
  ])('$answers and no form for 2 s: the file is "$left"', async ({ answers, left }) => {
    const { device, drive, id } = await pickedAndDone();
    const saves = answers.map(() => claim(device, id));
    await pass(60_000);

    answers.forEach((answer, i) => saves[i]?.[answer]());
    await pass(2001);
    await settle();

    expect(files(drive)).toEqual([left]);
    if (left.endsWith('trashed')) expect(listed(device)).toEqual([]);
  });

  it('one refused, the other under way past 2 s: kept, and Discard does nothing', async () => {
    const { device, drive, id } = await pickedAndDone();
    const first = claim(device, id);
    claim(device, id);
    first.refused();
    await pass(60_000);

    storeOf(device).discard(id);
    await settle();

    expect(listed(device)).toEqual(['a.png done']);
    expect(ownerOf(device, id)).toEqual(SAVING);
    expect(files(drive)).toEqual(['a.png']);
  });

  it('refused while the form is still open: it stays on the form', async () => {
    const { device, drive, id } = await pickedAndDone();
    storeOf(device).hold([id]);

    claim(device, id).refused();
    await pass(60_000);
    await settle();

    expect(listed(device)).toEqual(['a.png done']);
    expect(files(drive)).toEqual(['a.png']);
  });
});

describe('the upload of a stored Entry is finished', () => {
  it.each([
    { file: 'keep' as const, left: 'a.png' },
    { file: 'trash' as const, left: 'a.png trashed' },
  ])('finish "$file": off the list, the file is "$left"', async ({ file, left }) => {
    const { device, drive, id } = await pickedAndDone();
    claim(device, id).landed();

    storeOf(device).finish(id, file);

    expect(listed(device)).toEqual([]);
    await settle();
    expect(files(drive)).toEqual([left]);
  });
});

describe('money', () => {
  const rent = entryStatement('rent', 1000, { amount: 4321 as MinorUnits });
  const food = entryStatement('food', 1000, { amount: 555 as MinorUnits });
  const MONEY = [
    ['food', 555, 'default', '2026-12-12'],
    ['rent', 4321, 'default', '2026-12-12'],
  ];
  const stored = async (device: Device) => {
    await device.quiet();
    return {
      entries: (await entriesOn(device)).map((row) => [
        row.id,
        row.amount,
        row.account_id,
        row.occurred_on,
      ]),
      waiting: device.status().waiting,
    };
  };

  it('a discard, a landed and a refused claim change no Entry and add no change', async () => {
    const { device, drive } = await uploadDevice(world, { seed: [rent, food] });
    const ids = ['a.png', 'b.png', 'c.png'].map((name) => addOne(device, name));
    storeOf(device).hold(ids);
    await until(() => listed(device).every((line) => line.endsWith('done')));
    const before = await stored(device);
    expect(before.entries).toEqual(MONEY);
    expect(before.waiting).toBe(0);
    const [dropped = '', landed = '', refused = ''] = ids;

    storeOf(device).discard(dropped);
    claim(device, landed).landed();
    claim(device, refused).refused();
    await until(() => drive.trashedFiles().length > 0);

    expect(await stored(device)).toEqual(before);
    expect(files(drive).toSorted()).toEqual(['a.png trashed', 'b.png', 'c.png']);
  });
});
