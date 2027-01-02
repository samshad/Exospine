/**
 * R35 and plan §10: "Utilities" and "Bills and Utilities" in a CSV file, on the full list of a new
 * person and on the 12 of a person from before, read and saved by the real hooks.
 */
import {
  utcMillis,
  type Category,
  type CategoryId,
  type CurrencyCode,
  type ImportPlan,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { createCategoryStatement, listCategories } from '../repositories/categories-repository';
import { openApp } from './csv-import-setup';
import {
  BUILT_IN,
  deleted,
  FULL,
  landed,
  movedUnderHousing,
  OLD,
  renamed,
  seedAfter,
  switchedToIncome,
} from './csv-import-utilities-setup';

const CAD = 'CAD' as CurrencyCode;

const HEADER = 'id,account,amount,currency,date,kind,category name,category_kind';
const spend = (id: string, name: string) => `${id},Cash,-45.10,CAD,2026-02-03,standard,"${name}",`;

const money = { sub: null, amount: 4510, direction: 'outflow', date: '2026-02-03' };
const builtIn = (name: string) => ({
  ...money,
  id: BUILT_IN,
  name,
  kind: 'expense',
  parent: null,
});

async function importFile(
  app: Awaited<ReturnType<typeof openApp>>,
  ...rows: string[]
): Promise<ImportPlan> {
  const plan = app.planOf([HEADER, ...rows].join('\n'));
  await app.save(plan);
  return plan;
}

describe('R35: a CSV file finds the built-in Category under its other name', () => {
  it.each([
    { ...FULL, file: 'Utilities' },
    { ...FULL, file: '  uTILITIES  ' },
    { ...OLD, file: 'Bills and Utilities' },
    { ...OLD, file: '  BILLS and utilities  ' },
  ])('with $list, a row saying "$file" lands in "$name"', async ({ seed, name, size, file }) => {
    const app = await openApp(seed(CAD));

    await importFile(app, spend('e1', file));

    expect(await landed(app, ['e1'])).toEqual({ entries: [builtIn(name)], count: size });
  });

  it.each([FULL, OLD])(
    'with $list, the own Category "$otherName" gets the row',
    async ({ seed, size, otherName }) => {
      const own: Category = {
        id: 'own-bills' as CategoryId,
        name: otherName,
        kind: 'expense',
        parentId: null,
        colour: null,
        icon: null,
        emoji: null,
        sortOrder: 90,
        isArchived: false,
      };
      const app = await openApp([...seed(CAD), createCategoryStatement(own, utcMillis(1))]);

      await importFile(app, spend('e1', otherName));

      expect(await landed(app, ['e1'])).toEqual({
        entries: [{ ...money, id: 'own-bills', name: otherName, kind: 'expense', parent: null }],
        count: size + 1,
      });
    },
  );
});

const income = (id: string, name: string) =>
  `${id},Cash,120.00,CAD,2026-02-04,standard,${name},income`;
const newIncome = (name: string) => ({
  name,
  kind: 'income',
  parent: null,
  sub: null,
  amount: 12000,
  direction: 'inflow',
  date: '2026-02-04',
});

describe('plan §10: a file that says Income gets an Income Category of its own', () => {
  it.each([FULL, OLD])(
    'with $list, an Income row "$otherName" makes a new Income Category',
    async ({ seed, size, otherName }) => {
      const app = await openApp(seed(CAD));

      await importFile(app, income('e1', otherName));

      const after = await landed(app, ['e1']);
      expect(after).toMatchObject({ entries: [newIncome(otherName)], count: size + 1 });
      expect(after.entries[0]?.id).not.toBe(BUILT_IN);
    },
  );

  it.each([FULL, OLD])(
    'with $list, an Expense row then an Income row "$otherName" land in two Categories',
    async ({ seed, name, size, otherName }) => {
      const app = await openApp(seed(CAD));

      await importFile(app, `${spend('e1', otherName)}expense`, income('e2', otherName));

      const after = await landed(app, ['e1', 'e2']);
      expect(after).toMatchObject({
        entries: [builtIn(name), newIncome(otherName)],
        count: size + 1,
      });
      expect(after.entries[1]?.id).not.toBe(BUILT_IN);
    },
  );
});

// `left` is how many Categories there are once the person has made the change.
const changed = [
  ...[
    { ...OLD, did: 'renamed it', change: renamed, left: 12 },
    { ...FULL, did: 'renamed it', change: renamed, left: 272 },
    { ...OLD, did: 'moved it under Housing', change: movedUnderHousing, left: 12 },
    { ...OLD, did: 'deleted it', change: deleted, left: 11 },
    { ...FULL, did: 'deleted it', change: deleted, left: 263 },
  ].flatMap((row) => [row.name, row.otherName].map((file) => ({ ...row, file }))),
  // Its own name still matches exactly, so only the other name is asked here.
  ...[
    { ...OLD, did: 'made it Income', change: switchedToIncome, left: 12 },
    { ...FULL, did: 'made it Income', change: switchedToIncome, left: 272 },
  ].map((row) => ({ ...row, file: row.otherName })),
];

describe('plan §10: a built-in Category the person changed is not found by its other name', () => {
  it.each(changed)(
    'with $list, after the person $did, "$file" makes a new Category',
    async ({ seed, change, left, file }) => {
      const app = await openApp(await seedAfter(seed(CAD), change));
      expect(await listCategories(app.client)).toHaveLength(left);

      await importFile(app, spend('e1', file));

      const now = await landed(app, ['e1']);
      expect(now).toMatchObject({
        entries: [{ ...money, name: file, kind: 'expense', parent: null }],
        count: left + 1,
      });
      expect(now.entries[0]?.id).not.toBe(BUILT_IN);
    },
  );
});

describe('R35: the same file imported twice', () => {
  const twice = [FULL, OLD].flatMap(({ list, seed, name, size, otherName }) => [
    {
      list,
      seed,
      otherName,
      row: 'Expense',
      line: `Cash,-45.10,CAD,2026-02-03,standard,${otherName},expense`,
      entry: builtIn(name),
      count: size,
    },
    {
      list,
      seed,
      otherName,
      row: 'Income',
      line: `Cash,120.00,CAD,2026-02-04,standard,${otherName},income`,
      entry: newIncome(otherName),
      count: size + 1,
    },
  ]);

  it.each(twice)(
    'with $list, the $row row "$otherName" lands in the same Category both times',
    async ({ seed, line, entry, count }) => {
      const header = 'account,amount,currency,date,kind,category name,category_kind';
      const file = [header, line].join('\n');
      const app = await openApp(seed(CAD));
      await app.save(app.planOf(file));
      await app.knows(1);
      const first = await listCategories(app.client);
      expect(first).toHaveLength(count);

      const again = app.planOf(file);
      await app.save(again);

      expect(again.categoriesToCreate).toEqual([]);
      expect(await listCategories(app.client)).toEqual(first);
      const ids = (await app.stored()).map((stored) => stored.id);
      const after = await landed(app, ids);
      expect(after).toMatchObject({ entries: [entry, entry], count });
      expect(after.entries[1]?.id).toBe(after.entries[0]?.id);
      expect(after.entries[0]?.id === BUILT_IN).toBe(entry.kind === 'expense');
    },
  );
});
