/** R37, plan §7: Entries deleted beside unused ready-made Categories, on two Devices. */
import { afterEach, describe, expect, it } from 'vitest';

import type { CategoryId, CivilDate, Entry, MinorUnits } from '@/domain';
import { readyMadeRows } from '@/domain/sync/__tests__/helpers/ready-made-rows';

import {
  categoryIds,
  categoryNamed,
  deleteCategories,
  faultsOn,
  fullList,
  joinWith,
  moneyOf,
} from './helpers/sync-categories';
import { dataOf, entries, entryIds, entryStatement, holdings } from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';
import {
  behindBack,
  deleteMany,
  noticeKinds,
  numbered,
  safetyFiles,
} from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

const SLOW = 120_000;

/** Entry `e007` is of 1007 cents. */
const spent = (count: number, filed: Record<string, Partial<Entry>> = {}) =>
  numbered(count).map((id) =>
    entryStatement(id, 1000, {
      amount: (1000 + Number(id.slice(1))) as MinorUnits,
      ...filed[id],
    }),
  );
const dentist = (day: string): Partial<Entry> => ({
  categoryId: 'cat-health' as CategoryId,
  subcategoryId: 'cat-health-dentist' as CategoryId,
  occurredOn: day as CivilDate,
});
const held = (count: number) =>
  numbered(count).map((id) => ({ id, title: id, amount: 1000 + Number(id.slice(1)) }));

/** Insurance with its 4 Subcategories, and 5 Subcategories of Clothing: 10 unused ones. */
const clothing = readyMadeRows(0)
  .filter((row) => row.parent_id === 'cat-clothing')
  .slice(0, 5);
const ten = ['cat-insurance', ...clothing.map((row) => row.id)];

const allTen = [
  ...ten,
  ...readyMadeRows(0)
    .filter((row) => row.parent_id === 'cat-insurance')
    .map((row) => row.id),
];
const tenNames = (device: Device) =>
  Promise.all(allTen.map(async (id) => (await categoryNamed(device, id))?.name));

/**
 * Both hold 30 Entries and the full list; `a` deletes 21 Entries and 10 Categories, `b` looks.
 * `e003`, which goes, and `e025`, which stays, are for the Dentist, each on its own day.
 */
async function stopped() {
  const filed = { e003: dentist('2026-11-03'), e025: dentist('2026-10-25') };
  const a = await world.device(fullList(spent(30, filed)));
  const b = await world.device(fullList());
  expect(await entries(b)).toEqual(held(30));
  const before = { names: await tenNames(b), money: await moneyOf(b) };
  expect(before.names.filter(Boolean)).toHaveLength(10);
  expect(before.money).toHaveLength(30);
  const onDentist = { category_id: 'cat-health', subcategory_id: 'cat-health-dentist' };
  expect(before.money.filter((row) => row.category_id !== null)).toEqual([
    expect.objectContaining({ id: 'e003', occurred_on: '2026-11-03', ...onDentist }),
    expect.objectContaining({ id: 'e025', occurred_on: '2026-10-25', ...onDentist }),
  ]);
  await behindBack(b, async () => {
    await deleteMany(a, numbered(21));
    await deleteCategories(a, ten, 5000);
    await a.quiet();
  });
  expect(await categoryIds(a)).toHaveLength(262);
  await b.check();
  expect(b.status().notices).toEqual([expect.objectContaining({ kind: 'brake', count: 21 })]);
  return { a, b, before };
}

const expectBoth = async (devices: Device[], ids: string[], categories: number) => {
  for (const device of devices) {
    expect(await entryIds(device)).toEqual(ids);
    expect(await categoryIds(device)).toHaveLength(categories);
    expect(await faultsOn(device)).toEqual([]);
  }
};

describe('R37, plan §7: real Entries deleted beside 272 unused Categories', () => {
  it(
    '6 of 36 Entries stop Sync, and Apply keeps a Safety Backup',
    async () => {
      const a = await world.device(fullList());
      const b = await world.device(fullList());
      await b.save('entry:seed', spent(36));
      await b.quiet();
      await world.settle();
      expect(await entries(a)).toEqual(held(36));

      await behindBack(b, async () => {
        await deleteMany(a, numbered(6));
        await a.quiet();
      });
      await b.check();

      expect(b.status().notices).toEqual([expect.objectContaining({ kind: 'brake', count: 6 })]);
      expect(await entries(b)).toEqual(held(36));
      expect(safetyFiles(world.drive)).toEqual([]);

      expect(await b.database.sync.applyDeletions()).toEqual({ kind: 'done' });
      await b.quiet();

      expect(await entries(b)).toEqual(held(36).slice(6));
      expect(safetyFiles(world.drive).map((file) => file.properties.reason)).toEqual(['brake']);
    },
    SLOW,
  );

  /** Drive has deleted `gone` of the 36 Entries that the joining Device still holds. */
  async function firstJoin(gone: number) {
    const a = await world.device(fullList(spent(36)));
    await deleteMany(a, numbered(gone));
    await a.quiet();
    expect(safetyFiles(world.drive)).toEqual([]);
    const b = await joinWith(world, fullList(spent(36)));
    expect(await entries(b)).toEqual(held(36).slice(gone));
    return safetyFiles(world.drive);
  }

  it(
    'a first join that removes 6 of 36 Entries makes a Safety Backup of all 36 first',
    async () => {
      const safety = await firstJoin(6);

      expect(safety).toHaveLength(1);
      const saved = dataOf(safety[0]?.text ?? '').entries.map((row) => row.id);
      expect(saved.sort()).toEqual(numbered(36));
    },
    SLOW,
  );

  it(
    'a first join that removes 3 of 36 Entries makes no Safety Backup',
    async () => {
      expect(await firstJoin(3)).toEqual([]);
    },
    SLOW,
  );

  it(
    'Keep them brings back all 21 Entries and all 10 unused Categories on both Devices',
    async () => {
      const { a, b, before } = await stopped();

      expect(await b.database.sync.keepItems()).toEqual({ kind: 'done' });
      await world.settle();

      await expectBoth([a, b], numbered(30), 272);
      for (const device of [a, b]) {
        expect(await entries(device)).toEqual(held(30));
        expect(await tenNames(device)).toEqual(before.names);
        expect(await moneyOf(device)).toEqual(before.money);
      }
      const first = await Promise.all([a, b].map(holdings));
      expect(first[1]).toEqual(first[0]);
      await world.settle();
      expect(await Promise.all([a, b].map(holdings))).toEqual(first);
    },
    SLOW,
  );

  it(
    'Apply removes all of them on both Devices, and the next Sync is quiet',
    async () => {
      const { a, b } = await stopped();

      expect(await b.database.sync.applyDeletions()).toEqual({ kind: 'done' });
      await world.settle();

      await expectBoth([a, b], numbered(9, 22), 262);
      for (const device of [a, b]) expect(await entries(device)).toEqual(held(30).slice(21));
      const first = await Promise.all([a, b].map(holdings));
      expect(first[1]).toEqual(first[0]);
      await world.settle();
      expect(await Promise.all([a, b].map(holdings))).toEqual(first);
      expect(noticeKinds(a)).toEqual([]);
      expect(noticeKinds(b)).not.toContain('brake');
    },
    SLOW,
  );
});
