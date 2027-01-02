/** R37, plan §7: what a person with two Devices sees when ready-made Categories go. */
import { afterEach, describe, expect, it } from 'vitest';

import { readyMadeRows } from '@/domain/sync/__tests__/helpers/ready-made-rows';

import {
  addSuggested,
  categoryIds,
  changeCategory,
  deleteCategories,
  fullList,
  putBack,
} from './helpers/sync-categories';
import { holdings } from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';
import { behindBack, noticeKinds } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

const SLOW = 120_000;
const rows = readyMadeRows(0);
const mains = rows.filter((row) => row.parent_id === null).map((row) => row.id);
const under = (...parents: string[]) =>
  rows.filter((row) => parents.includes(row.parent_id ?? '')).map((row) => row.id);

/** 15 of Health, 13 of Car and 2 of Shopping. */
const thirty = [...under('cat-health', 'cat-car'), ...under('cat-shopping').slice(0, 2)];
/** Not among the old 12; they have 13, 11 and 6 Subcategories. */
const addedMains = ['cat-car', 'cat-house-and-garden', 'cat-education'];

const twoFull = async () => {
  const a = await world.device(fullList());
  const b = await world.device(fullList());
  return { a, b };
};

/** The old 12 on both; `a` then takes 3 Categories and their 30 Subcategories from the suggestions. */
async function twoWithSuggested() {
  const a = await world.device();
  const b = await world.device();
  const added = await addSuggested(
    a,
    { categories: addedMains, subcategories: under(...addedMains) },
    2000,
  );
  expect(added.categoryIds).toHaveLength(3);
  expect(added.subcategoryIds).toHaveLength(30);
  await world.settle();
  expect(await categoryIds(b)).toHaveLength(45);
  return { a, b };
}

/** `a` does `work` unseen; then `b` looks. */
async function thenLooks(a: Device, b: Device, work: () => Promise<unknown>) {
  await behindBack(b, async () => {
    await work();
    await a.quiet();
  });
  await b.check();
}

const stoppedWith = (b: Device, count: number) => {
  expect(b.status().notices).toEqual([expect.objectContaining({ kind: 'brake', count })]);
};

describe('R37, plan §7: tidying away ready-made Categories nobody used', () => {
  it.each([
    ['30 unused Subcategories', thirty, 242],
    ['all 30 Categories with their Subcategories', mains, 0],
  ])(
    'deleting %s does not stop Sync, and both Devices hold the same',
    async (_, ids, left) => {
      const { a, b } = await twoFull();

      await thenLooks(a, b, () => deleteCategories(a, ids, 5000));

      expect(noticeKinds(b)).toEqual([]);
      await world.settle();
      expect(noticeKinds(a)).toEqual([]);
      expect(await categoryIds(b)).toHaveLength(left);
      expect(await holdings(b)).toEqual(await holdings(a));
    },
    SLOW,
  );

  it(
    '30 never used, deleted, put back with Undo and deleted again do not stop Sync',
    async () => {
      const { a, b } = await twoFull();
      await deleteCategories(a, thirty, 3000);
      await putBack(a, thirty, 4000);
      await world.settle();
      expect(await categoryIds(b)).toHaveLength(272);

      await thenLooks(a, b, () => deleteCategories(a, thirty, 6000));

      expect(b.status().notices).toEqual([]);
    },
    SLOW,
  );
});

describe('R37, plan §7: ready-made Categories that were touched count', () => {
  it(
    'deleting 30 Subcategories and their 3 Categories added from suggestions stops Sync with 33',
    async () => {
      const { a, b } = await twoWithSuggested();

      await thenLooks(a, b, () => deleteCategories(a, addedMains, 5000));

      stoppedWith(b, 33);
      expect(await categoryIds(b)).toHaveLength(45);
    },
    SLOW,
  );

  it(
    'deleting them, Undo, and deleting them again stops Sync with 33',
    async () => {
      const { a, b } = await twoWithSuggested();
      await deleteCategories(a, addedMains, 3000);
      await putBack(a, addedMains, 4000);
      await world.settle();
      expect(noticeKinds(b)).toEqual([]);
      expect(await categoryIds(b)).toHaveLength(45);

      await thenLooks(a, b, () => deleteCategories(a, addedMains, 6000));

      stoppedWith(b, 33);
    },
    SLOW,
  );

  const rename = async (device: Device) => {
    for (const id of thirty) await changeCategory(device, id, { name: `My ${id}` }, 2000);
  };

  it(
    'deleting 30 that were renamed and synced stops Sync with 30',
    async () => {
      const { a, b } = await twoFull();
      await rename(a);
      await world.settle();

      await thenLooks(a, b, () => deleteCategories(a, thirty, 5000));

      stoppedWith(b, 30);
      expect(await categoryIds(b)).toHaveLength(272);
    },
    SLOW,
  );

  it(
    'a later delete of 30 that only the other Device had renamed stops that Device with 30',
    async () => {
      const { a, b } = await twoFull();

      await thenLooks(a, b, async () => {
        await rename(b);
        await deleteCategories(a, thirty, 5000);
      });

      stoppedWith(b, 30);
      expect(await categoryIds(b)).toHaveLength(272);
    },
    SLOW,
  );
});
