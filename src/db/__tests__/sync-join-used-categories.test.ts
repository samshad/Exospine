/** R36, plan §6: what a joining Device has used, changed or deleted, and what Drive has. */
import { afterEach, describe, expect, it } from 'vitest';

import { readyMadeRows } from '@/domain/sync/__tests__/helpers/ready-made-rows';
import { categoryRow } from '@/domain/sync/__tests__/helpers/rows';
import {
  budgetLimitRow,
  budgetRow,
  loanRow,
  savedTitleRow,
} from '@/domain/sync/__tests__/helpers/rows-plan';

import type { Statement } from '../client/db-client';
import * as sync from './helpers/sync-categories';
import { uploaded } from './helpers/sync-data';
import { createWorld, type Device, type DeviceOptions } from './helpers/sync-devices';
import {
  both,
  doubleNames,
  joinAfter,
  old12And,
  pairs,
  renamed,
  reportOn,
  rows,
  spent,
} from './helpers/sync-join-used';

const { addSuggested, categoryIds, categoryNamed, expectSoundJoin, fullList, moneyOf } = sync;

const world = createWorld();
afterEach(() => {
  world.end();
});

describe('R36, plan §6: new list and Entries here, the old 12 in Drive', () => {
  it('keeps the names of Drive and the used ready-made rows; the unused ones go', async () => {
    const a = await world.device({
      seed: [spent('rent', 'cat-housing'), renamed('cat-groceries', 'Food shopping', 5000)],
    });
    const moneyA = await moneyOf(a);
    const { b, money } = await joinAfter(
      world,
      fullList([
        spent('vet', 'cat-pets', 'cat-pets-vet'),
        spent('hydro', 'cat-utilities', 'cat-utilities-electricity'),
      ]),
    );

    await expectSoundJoin(world, [a, b], [moneyA, money]);
    await both(a, b, old12And('cat-pets', 'cat-pets-vet', 'cat-utilities-electricity'));
    expect(await categoryNamed(a, 'cat-utilities')).toMatchObject({ name: 'Utilities' });
    expect(await categoryNamed(b, 'cat-groceries')).toMatchObject({ name: 'Food shopping' });
    expect(await doubleNames(a)).toEqual([]);
    expect(await pairs(a)).toEqual([
      { id: 'hydro', category_id: 'cat-utilities', subcategory_id: 'cat-utilities-electricity' },
      { id: 'rent', category_id: 'cat-housing', subcategory_id: null },
      { id: 'vet', category_id: 'cat-pets', subcategory_id: 'cat-pets-vet' },
    ]);
  });

  it.each<{ use: string; seed: Statement[]; named: string }>([
    {
      use: 'an Entry',
      seed: [spent('food', 'cat-pets')],
      named: "SELECT id FROM entries WHERE category_id = 'cat-pets'",
    },
    {
      use: 'a Saved Title',
      seed: rows('saved_titles', savedTitleRow({ category_id: 'cat-pets' })),
      named: "SELECT id FROM saved_titles WHERE category_id = 'cat-pets'",
    },
    {
      use: 'a Loan',
      seed: rows('loans', loanRow({ counted_category_id: 'cat-pets' })),
      named: "SELECT id FROM loans WHERE counted_category_id = 'cat-pets'",
    },
    {
      use: 'a Budget that names it',
      seed: rows('budgets', budgetRow({ included_category_ids: '["cat-pets"]' })),
      named: `SELECT id FROM budgets WHERE included_category_ids = '["cat-pets"]'`,
    },
    {
      use: 'a Category Limit',
      seed: [
        ...rows('budgets', budgetRow()),
        ...rows('budget_category_limits', budgetLimitRow({ category_id: 'cat-pets' })),
      ],
      named: "SELECT budget_id FROM budget_category_limits WHERE category_id = 'cat-pets'",
    },
    {
      use: 'a Saved Report filter',
      seed: reportOn('cat-pets'),
      named: "SELECT id FROM saved_reports WHERE filter LIKE '%cat-pets%'",
    },
  ])('keeps Pets on both when $use uses it', async ({ seed, named }) => {
    const a = await world.device();
    const { b, money } = await joinAfter(world, fullList(seed));

    await expectSoundJoin(world, [a, b], [money]);
    await both(a, b, old12And('cat-pets'));
    expect(await a.query(named)).toHaveLength(1);
  });

  it.each([
    { what: 'Category', id: 'cat-pets', ids: old12And('cat-pets') },
    { what: 'Subcategory', id: 'cat-pets-vet', ids: old12And('cat-pets', 'cat-pets-vet') },
  ])('keeps a renamed, unused $what that Drive never had', async ({ id, ids }) => {
    const a = await world.device();
    const { b, money } = await joinAfter(world, fullList([renamed(id, 'Animals', 5000)]));

    await expectSoundJoin(world, [a, b], [money]);
    await both(a, b, ids);
    expect(await categoryNamed(a, id)).toMatchObject({ name: 'Animals' });
  });

  it('keeps unused ones added from Suggested categories', async () => {
    const a = await world.device();
    const { b, money } = await joinAfter(world, {}, (own) =>
      addSuggested(own, { categories: ['cat-pets'], subcategories: ['cat-pets-vet'] }, 5000),
    );

    await expectSoundJoin(world, [a, b], [money]);
    await both(a, b, old12And('cat-pets', 'cat-pets-vet'));
  });
});

describe('R36, plan §6: the old 12 and Entries here, the full list in Drive', () => {
  it('gives both the 272, nothing double, and the 12 as Drive has them', async () => {
    const a = await world.device(fullList([renamed('cat-groceries', 'Food shopping', 5000)]));
    const moneyA = await moneyOf(a);
    const { b, money } = await joinAfter(world, {
      seed: [spent('hydro', 'cat-utilities'), spent('milk', 'cat-groceries')],
    });

    await expectSoundJoin(world, [a, b], [moneyA, money]);
    expect(await categoryIds(b)).toHaveLength(272);
    expect(await categoryNamed(b, 'cat-utilities')).toMatchObject({ name: 'Bills and Utilities' });
    expect(await categoryNamed(b, 'cat-groceries')).toMatchObject({ name: 'Food shopping' });
    expect(await doubleNames(b)).toEqual([]);
  });
});

/** `a` has the full list and has deleted Pets, with its 7 Subcategories, stamped 5000. */
async function petsDeletedInDrive() {
  const a = await world.device(fullList());
  await sync.deleteCategories(a, ['cat-pets'], 5000);
  await a.quiet();
  return a;
}

const petsOf = async (device: Device) =>
  (await categoryIds(device)).filter((id) => id.startsWith('cat-pets'));

describe('R36, plan §6: deleted in Drive', () => {
  it.each<{ here: string; seed: Statement[]; at: number; pets: string[] }>([
    { here: 'unused and unchanged: stays deleted', seed: [], at: 9000, pets: [] },
    {
      here: 'Vet used by an Entry: Pets and Vet stay, the other six stay deleted',
      seed: [spent('jab', 'cat-pets', 'cat-pets-vet')],
      at: 0,
      pets: ['cat-pets', 'cat-pets-vet'],
    },
    {
      here: 'Pets renamed after the delete: it stays',
      seed: [renamed('cat-pets', 'Animals', 9000)],
      at: 0,
      pets: ['cat-pets'],
    },
    {
      here: 'Pets renamed before the delete: it goes',
      seed: [renamed('cat-pets', 'Animals', 4000)],
      at: 0,
      pets: [],
    },
    {
      here: 'Vet renamed after the delete: Vet stays with Pets',
      seed: [renamed('cat-pets-vet', 'Animal doctor', 9000)],
      at: 0,
      pets: ['cat-pets', 'cat-pets-vet'],
    },
  ])('$here', async ({ seed, at, pets }) => {
    const a = await petsDeletedInDrive();
    const { b, money } = await joinAfter(world, fullList(seed, at));

    await expectSoundJoin(world, [a, b], [money]);
    expect(await petsOf(a)).toEqual(pets);
    expect(await petsOf(b)).toEqual(pets);
    expect(await categoryIds(a)).toHaveLength(264 + pets.length);
  });
});

describe('R36, plan §6: deleted or archived here, still in Drive', () => {
  it.each<{ did: string; work: (b: Device) => Promise<unknown> }>([
    { did: 'deleted', work: (b) => sync.deleteCategories(b, ['cat-pets'], 9000) },
    { did: 'archived', work: (b) => sync.changeCategory(b, 'cat-pets', { is_archived: 1 }, 9000) },
  ])('brings back Pets that was $did here, as Drive has it', async ({ work }) => {
    const a = await world.device(fullList());
    const { b, money } = await joinAfter(world, fullList(), work);

    await expectSoundJoin(world, [a, b], [money]);
    expect(await categoryIds(a)).toHaveLength(272);
    expect(await categoryNamed(b, 'cat-pets')).toMatchObject({ name: 'Pets', is_archived: 0 });
    expect(await categoryNamed(a, 'cat-pets')).toMatchObject({ name: 'Pets', is_archived: 0 });
  });
});

describe('R36, plan §6: nothing in Drive', () => {
  it('sends up all 272 rows as they are', async () => {
    const a = await world.device(fullList([spent('jab', 'cat-pets', 'cat-pets-vet')], 100));
    const sent = (await uploaded(world.drive, a)).categories;
    const byId = (x: { id: string }, y: { id: string }) => (x.id < y.id ? -1 : 1);
    expect(sent).toHaveLength(272);
    expect([...sent].sort(byId)).toEqual(readyMadeRows(100).sort(byId));
    const money = await moneyOf(a);

    const b = await sync.joinWith(world, fullList());

    await expectSoundJoin(world, [a, b], [money]);
    expect(await categoryIds(b)).toHaveLength(272);
  });
});

const ownPets = rows('categories', categoryRow({ id: 'own-pets', name: 'Pets' }));
const onOwn = [...ownPets, spent('mine', 'own-pets')];
const onReadyMade = spent('ready', 'cat-pets');

describe('R36, plan §6: the same name, one made by the person', () => {
  it.each<{ where: string; drive: DeviceOptions; here: DeviceOptions; count: number }>([
    { where: 'Drive', drive: { seed: onOwn }, here: fullList([onReadyMade]), count: 14 },
    { where: 'this Device', drive: fullList([onReadyMade]), here: { seed: onOwn }, count: 273 },
  ])('keeps two Pets when their own one is in $where', async ({ drive, here, count }) => {
    const a = await world.device(drive);
    const moneyA = await moneyOf(a);
    const { b, money } = await joinAfter(world, here);

    await expectSoundJoin(world, [a, b], [moneyA, money]);
    expect(await categoryIds(a)).toHaveLength(count);
    expect(await a.query("SELECT id FROM categories WHERE name = 'Pets' ORDER BY id")).toEqual([
      { id: 'cat-pets' },
      { id: 'own-pets' },
    ]);
    expect(await pairs(a)).toEqual([
      { id: 'mine', category_id: 'own-pets', subcategory_id: null },
      { id: 'ready', category_id: 'cat-pets', subcategory_id: null },
    ]);
  });
});
