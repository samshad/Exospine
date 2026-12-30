/**
 * The bounds of fault 5 (plan §9 and §10, Boss Man's decision): "Replace" must never end as
 * "Combine", yet a Device with a marker in Drive and no Device file is never left without a way on.
 * `a` has `rent` $11.00, `b` has `tea` $12.00.
 */
import { afterEach, describe, expect, it } from 'vitest';

import type { MinorUnits } from '@/domain';

import { deviceFiles, entries, entryStatement, ownFileName, uploaded } from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';
import {
  deviceEpochs,
  epochMarker,
  joinChoice,
  joinChoiceAfterRestore,
  noticeKinds,
  untouchedAfterRestore,
} from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

const RENT = { rent: 1100 };
const TEA = { tea: 1200 };
const BOTH = { ...RENT, ...TEA };
const tea = () => entryStatement('tea', 1000, { amount: 1200 as MinorUnits });

/** Id to amount. */
const money = async (device: Device) =>
  Object.fromEntries((await entries(device)).map((row) => [row.id, row.amount]));
const inDrive = async (device: Device) =>
  Object.fromEntries(
    (await uploaded(world.drive, device)).entries.map((row) => [row.id, row.amount]),
  );

/** Takes the Device's only file out of Drive; what it returns puts it back. */
async function takeAway(device: Device) {
  const name = await ownFileName(device);
  const [file, ...more] = deviceFiles(world.drive).filter((one) => one.name === name);
  if (!file || more.length > 0) throw new Error('not one file of this Device (test)');
  device.close();
  await world.drive.remove(file.id);
  return () => {
    world.drive.seed(file.name, file.text, file.properties);
  };
}

/** `b` uploaded its own data alone, under the marker's epoch, and is asked nothing. */
async function uploadedItsOwn(b: Device) {
  expect(noticeKinds(b)).toEqual([]);
  expect(await money(b)).toEqual(TEA);
  expect(await inDrive(b)).toEqual(TEA);
  expect(deviceFiles(world.drive)).toHaveLength(1);
  const [marker] = epochMarker(world.drive);
  expect(marker).toMatchObject({ epoch: 1 });
  expect(deviceEpochs(world.drive)).toEqual([{ epoch: '1', restoreId: marker?.restoreId }]);
}

describe('fault 5 (a): a Restore marker and no Device file, a Device never asked (plan §9)', () => {
  it('joins without a question and uploads its first file', async () => {
    const { a, b } = await untouchedAfterRestore(world);
    await takeAway(a);
    await b.save('entry:tea', [tea()]);

    await b.connect();

    await uploadedItsOwn(b);
    await b.restart();
    await uploadedItsOwn(b);
  });
});

/** `b` is asked Combine or Replace after a Restore, and `a`'s file goes away. */
async function askedAndGone() {
  const { a, b } = await joinChoiceAfterRestore(world);
  expect(noticeKinds(b)).toEqual(['join-choice']);
  expect(deviceFiles(world.drive)).toHaveLength(1);
  const bringBack = await takeAway(a);
  return { a, b, bringBack };
}

/** "Combine" uploads `b`'s data; when `a`'s file is back, both hold both. */
async function combines(a: Device, b: Device, bringBack: () => void) {
  expect(await b.database.sync.combine()).toEqual({ kind: 'done' });
  await b.quiet();

  expect(noticeKinds(b)).toEqual([]);
  expect(await money(b)).toEqual(TEA);
  expect(await inDrive(b)).toEqual(TEA);
  expect(deviceFiles(world.drive)).toHaveLength(1);

  bringBack();
  await a.restart();
  await world.settle();

  for (const each of [a, b]) {
    // `a` made the Restore, so it keeps the notice of its own Safety Backup.
    expect(noticeKinds(each)).toEqual(each === a ? ['safety-saved'] : []);
    expect(await money(each)).toEqual(BOTH);
    expect(await inDrive(each)).toEqual(BOTH);
  }
}

describe("fault 5 (b): the question is open and the other Device's file goes away (plan §10)", () => {
  it('"Combine" pressed at once uploads this data, and later both hold both', async () => {
    const { a, b, bringBack } = await askedAndGone();

    await combines(a, b, bringBack);
  });

  it('stays asked after Sync looked again, uploads nothing, and "Combine" still works', async () => {
    const { a, b, bringBack } = await askedAndGone();

    await b.check();

    expect(noticeKinds(b)).toEqual(['join-choice']);
    expect(await money(b)).toEqual(TEA);
    expect(deviceFiles(world.drive)).toEqual([]);
    await combines(a, b, bringBack);
  });
});

/** Every file of `a` and its data are gone; `rent` never comes back to anyone. */
async function erasedStaysErased(a: Device, b: Device) {
  const [marker] = epochMarker(world.drive);
  const epoch = marker?.epoch ?? -1;
  expect(marker).toMatchObject({ erasedEpoch: epoch });
  expect(epoch).toBeGreaterThan(0);
  for (let start = 0; start < 2; start += 1) {
    expect(noticeKinds(b)).toEqual([]);
    expect(await money(a)).toEqual({});
    expect(await money(b)).toEqual(TEA);
    expect(await inDrive(b)).toEqual(TEA);
    expect(deviceFiles(world.drive)).toHaveLength(1);
    expect(deviceEpochs(world.drive)).toEqual([
      { epoch: String(epoch), restoreId: marker?.restoreId },
    ]);
    await b.restart();
  }
}

describe('fault 5 (c): after an Erase All Data, plan §9 holds', () => {
  it('a Device never asked joins without a question and uploads its own data', async () => {
    const a = await world.device({
      seed: [entryStatement('rent', 1000, { amount: 1100 as MinorUnits })],
    });
    expect(await inDrive(a)).toEqual(RENT);
    expect(await a.database.sync.eraseAll()).toEqual({ kind: 'done' });
    await a.quiet();

    const b = await world.device({ seed: [tea()] });

    await erasedStaysErased(a, b);
  });

  it('a Device with the question open is asked no more and uploads its own data', async () => {
    const { a, b } = await joinChoice(world);
    expect(noticeKinds(b)).toEqual(['join-choice']);
    expect(await a.database.sync.eraseAll()).toEqual({ kind: 'done' });
    await a.quiet();

    await b.check();

    await erasedStaysErased(a, b);
  });
});
