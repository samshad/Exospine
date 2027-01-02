/** R37, plan §7: Categories a person renamed go away on another Device. */
import { afterEach, describe, expect, it } from 'vitest';

import { readyMadeRows } from '@/domain/sync/__tests__/helpers/ready-made-rows';

import {
  categoryIds,
  categoryNamed,
  changeCategory,
  deleteCategories,
  fullList,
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
const under = (...parents: string[]) =>
  rows.filter((row) => parents.includes(row.parent_id ?? '')).map((row) => row.id);

/** 15 of Health, 13 of Car and 2 of Shopping; nothing uses them. */
const thirty = [...under('cat-health', 'cat-car'), ...under('cat-shopping').slice(0, 2)];

const rename = async (device: Device) => {
  for (const id of thirty) await changeCategory(device, id, { name: `My ${id}` }, 2000);
};

const names = (device: Device) =>
  Promise.all(thirty.map(async (id) => (await categoryNamed(device, id))?.name));

/**
 * Three Devices with the full list. While `b` is away, `a` does `first`, `c` takes that in and then
 * deletes the 30. `b` comes back and looks.
 */
async function bComesBack(first: (a: Device) => Promise<unknown>) {
  const a = await world.device(fullList());
  const b = await world.device(fullList());
  const c = await world.device(fullList());
  expect(thirty).toHaveLength(30);
  const old = await names(b);

  await behindBack(b, async () => {
    await first(a);
    await a.quiet();
    await c.check();
    expect(await names(c)).toEqual(await names(a));
    await deleteCategories(c, thirty, 5000);
    await c.quiet();
  });
  expect(await categoryIds(c)).toHaveLength(242);
  expect(await names(b)).toEqual(old);
  await b.check();
  return { a, b, c, old };
}

describe('R37, plan §7: renamed on one Device, deleted on another', () => {
  it(
    'a Device that still has the old names is told Sync stopped, with 30',
    async () => {
      const { a, b, old } = await bComesBack(rename);

      expect(b.status().notices).toEqual([expect.objectContaining({ kind: 'brake', count: 30 })]);
      expect(await categoryIds(b)).toHaveLength(272);
      expect(await names(a)).not.toContain(old[0]);
    },
    SLOW,
  );

  it(
    'without the rename, Sync does not stop and the 30 are gone on that Device',
    async () => {
      const { a, b, c } = await bComesBack(() => Promise.resolve());

      expect(noticeKinds(b)).toEqual([]);
      expect(await categoryIds(b)).toHaveLength(242);
      await world.settle();
      for (const device of [a, b, c]) expect(noticeKinds(device)).toEqual([]);
      expect(await holdings(b)).toEqual(await holdings(c));
      expect(await holdings(a)).toEqual(await holdings(c));
    },
    SLOW,
  );
});
