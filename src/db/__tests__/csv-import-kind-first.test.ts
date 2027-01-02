/**
 * Issue #1035 + R35 (#967): CSV import matches a row's Category by the row's own Kind first
 * (exact name in own Kind, then R35 built-in pair in own Kind, then exact name in other Kind,
 * then create new) across preview (`buildImportPlan`) and save (`useCsvImport`).
 */
import {
  utcMillis,
  type Category,
  type CategoryId,
  type CurrencyCode,
  type Entry,
  type ImportPlan,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { createCategoryStatement, listCategories } from '../repositories/categories-repository';
import { openApp } from './csv-import-setup';
import { archived, BUILT_IN, FULL, landed, OLD, seedAfter } from './csv-import-utilities-setup';

const CAD = 'CAD' as CurrencyCode;
const HEAD = 'account,amount,currency,date,kind,category name,category_kind';

const expenseRow = (name: string, amount = '-45.10', date = '2026-02-03') =>
  `Cash,${amount},CAD,${date},standard,${name},expense`;
const incomeRow = (name: string) => `Cash,120.00,CAD,2026-02-04,standard,${name},income`;

const makeCategory = (id: string, name: string, kind: 'expense' | 'income'): Category => ({
  id: id as CategoryId,
  name,
  kind,
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 90,
  isArchived: false,
});

const snapshot = (entry: Entry) => ({
  categoryId: entry.categoryId,
  subcategoryId: entry.subcategoryId,
  amount: entry.amount,
  direction: entry.direction,
  occurredOn: entry.occurredOn,
});

const expectNoNewCategories = (plan: ImportPlan) => {
  expect(plan.newCategories).toEqual([]);
  expect(plan.categoriesToCreate).toEqual([]);
};

async function seedEntries(app: Awaited<ReturnType<typeof openApp>>, csv: string) {
  const plan = app.planOf(csv);
  await app.save(plan);
  await app.knows(plan.entriesToSave.length);
  const ids = (await app.stored()).map((s) => s.id);
  const entries = await Promise.all(ids.map((id) => app.entry(id)));
  return {
    plan,
    ids,
    categories: await listCategories(app.client),
    snapshots: entries.map(snapshot),
  };
}

async function expectUnchanged(
  app: Awaited<ReturnType<typeof openApp>>,
  ids: readonly string[],
  before: ReturnType<typeof snapshot>[],
) {
  const after = await Promise.all(ids.map((id) => app.entry(id)));
  expect(after.map(snapshot)).toEqual(before);
}

async function addedLanded(app: Awaited<ReturnType<typeof openApp>>, beforeIds: readonly string[]) {
  const addedIds = (await app.stored()).map((s) => s.id).filter((id) => !beforeIds.includes(id));
  return landed(app, addedIds);
}

describe('Issue #1035: same file with Expense and Income imported twice', () => {
  it.each([FULL, OLD])(
    'with $list, both imports keep Expense in built-in and Income in the same new Category',
    async ({ seed, name, size, otherName }) => {
      const file = [HEAD, expenseRow(otherName), incomeRow(otherName)].join('\n');
      const app = await openApp(seed(CAD));
      const newCat = [{ name: otherName, kind: 'income', parentId: null }];

      const first = await seedEntries(app, file);
      expect(first.plan.newCategories).toMatchObject(newCat);
      expect(first.plan.categoriesToCreate).toMatchObject(newCat);
      expect(first.categories).toHaveLength(size + 1);
      const firstLanded = await landed(app, first.ids);
      const expenseEntry = firstLanded.entries.find((e) => e.direction === 'outflow');
      const incomeEntry = firstLanded.entries.find((e) => e.direction === 'inflow');
      expect(expenseEntry).toMatchObject({ id: BUILT_IN, name, kind: 'expense', amount: 4510 });
      expect(incomeEntry).toMatchObject({ name: otherName, kind: 'income', amount: 12000 });
      expect(incomeEntry?.id).not.toBe(BUILT_IN);

      const secondPlan = app.planOf(file);
      expectNoNewCategories(secondPlan);
      await app.save(secondPlan);
      await app.knows(4);

      expect(await listCategories(app.client)).toEqual(first.categories);
      await expectUnchanged(app, first.ids, first.snapshots);
      const added = await addedLanded(app, first.ids);
      expect(added.entries.find((e) => e.direction === 'outflow')).toMatchObject({
        id: BUILT_IN,
        name,
        kind: 'expense',
        amount: 4510,
      });
      expect(added.entries.find((e) => e.direction === 'inflow')).toMatchObject({
        id: incomeEntry?.id,
        name: otherName,
        kind: 'income',
        amount: 12000,
      });
    },
  );
});

describe('Issue #1035: Income before Expense in the same file', () => {
  it.each([FULL, OLD])(
    'with $list, Income creates its Category and Expense still lands in built-in',
    async ({ seed, name, size, otherName }) => {
      const file = [HEAD, incomeRow(otherName), expenseRow(otherName)].join('\n');
      const app = await openApp(seed(CAD));

      const result = await seedEntries(app, file);
      expect(result.plan.categoriesToCreate).toMatchObject([
        { name: otherName, kind: 'income', parentId: null },
      ]);
      const after = await landed(app, result.ids);
      expect(after.count).toBe(size + 1);
      const inc = after.entries.find((e) => e.direction === 'inflow');
      const exp = after.entries.find((e) => e.direction === 'outflow');
      expect(inc).toMatchObject({ name: otherName, kind: 'income', amount: 12000 });
      expect(inc?.id).not.toBe(BUILT_IN);
      expect(exp).toMatchObject({ id: BUILT_IN, name, kind: 'expense', amount: 4510 });
    },
  );
});

describe('Issue #1035: later bill-only file after Income Category exists', () => {
  const cases = [FULL, OLD].flatMap((person) => [
    { ...person, kind: 'with a Kind column', auto: false },
    { ...person, kind: 'as a bank CSV without a Kind column', auto: true },
  ]);

  it.each(cases)(
    'with $list $kind, the later bill lands in built-in Expense',
    async ({ seed, name, otherName, auto }) => {
      const app = await openApp(seed(CAD));
      const first = await seedEntries(
        app,
        [HEAD, expenseRow(otherName), incomeRow(otherName)].join('\n'),
      );
      const laterPlan = auto
        ? app.planAuto(
            [
              'Date,Description,Amount,Category',
              `2026-03-03,Electric bill,-62.30,${otherName}`,
            ].join('\n'),
          )
        : app.planOf([HEAD, expenseRow(otherName, '-62.30', '2026-03-03')].join('\n'));
      expectNoNewCategories(laterPlan);
      await app.save(laterPlan);
      await app.knows(3);

      expect(await listCategories(app.client)).toEqual(first.categories);
      await expectUnchanged(app, first.ids, first.snapshots);
      const added = await addedLanded(app, first.ids);
      expect(added.entries).toMatchObject([
        { id: BUILT_IN, name, kind: 'expense', amount: 6230, direction: 'outflow' },
      ]);
    },
  );
});

describe('Issue #1035: precedence edge cases', () => {
  it('exact name in own Kind wins over both R35 built-in and other-Kind match', async () => {
    const ownExpense = makeCategory('own-util-exp', 'Utilities', 'expense');
    const ownIncome = makeCategory('own-util-inc', 'Utilities', 'income');
    const app = await openApp([
      ...FULL.seed(CAD),
      createCategoryStatement(ownExpense, utcMillis(1)),
      createCategoryStatement(ownIncome, utcMillis(2)),
    ]);

    const file = [HEAD, expenseRow('Utilities'), incomeRow('Utilities')].join('\n');
    const plan = app.planOf(file);
    expectNoNewCategories(plan);
    await app.save(plan);

    const ids = (await app.stored()).map((s) => s.id);
    const after = await landed(app, ids);
    expect(after.count).toBe(FULL.size + 2);
    expect(after.entries.find((e) => e.direction === 'outflow')).toMatchObject({
      id: 'own-util-exp',
      name: 'Utilities',
      kind: 'expense',
    });
    expect(after.entries.find((e) => e.direction === 'inflow')).toMatchObject({
      id: 'own-util-inc',
      name: 'Utilities',
      kind: 'income',
    });
  });

  it('falls back to other Kind when the name exists only there', async () => {
    const salary = makeCategory('cat-salary', 'Salary', 'income');
    const app = await openApp([createCategoryStatement(salary, utcMillis(1))]);

    const plan = app.planOf([HEAD, expenseRow('Salary', '-5.00')].join('\n'));
    expectNoNewCategories(plan);
    await app.save(plan);

    const ids = (await app.stored()).map((s) => s.id);
    const after = await landed(app, ids);
    expect(after.entries).toMatchObject([
      { id: 'cat-salary', name: 'Salary', kind: 'income', amount: 500, direction: 'outflow' },
    ]);
  });

  it('matches built-in Subcategory under built-in Expense, not Income Utilities', async () => {
    const ownIncome = makeCategory('own-util-inc', 'Utilities', 'income');
    const app = await openApp([
      ...FULL.seed(CAD),
      createCategoryStatement(ownIncome, utcMillis(1)),
    ]);
    const before = await listCategories(app.client);
    const electricity = before.find(
      (c) => c.parentId === BUILT_IN && c.name === 'Electricity' && c.kind === 'expense',
    );
    expect(electricity).toBeDefined();

    const header = 'account,amount,currency,date,kind,category name,subcategory name,category_kind';
    const row = 'Cash,-45.10,CAD,2026-02-03,standard,Utilities,Electricity,expense';
    const plan = app.planOf([header, row].join('\n'));
    expectNoNewCategories(plan);
    await app.save(plan);

    const ids = (await app.stored()).map((s) => s.id);
    const after = await landed(app, ids);
    expect(after.count).toBe(before.length);
    expect(after.entries).toMatchObject([
      { id: BUILT_IN, name: FULL.name, kind: 'expense', sub: electricity?.id },
    ]);
  });

  it('matches archived built-in Expense over active Income Utilities and counts it', async () => {
    const ownIncome = makeCategory('own-util-inc', 'Utilities', 'income');
    const seeded = await seedAfter(FULL.seed(CAD), archived);
    const app = await openApp([...seeded, createCategoryStatement(ownIncome, utcMillis(2))]);
    expect((await listCategories(app.client)).find((c) => c.id === BUILT_IN)?.isArchived).toBe(
      true,
    );

    const plan = app.planOf([HEAD, expenseRow('Utilities')].join('\n'));
    expectNoNewCategories(plan);
    expect(plan.entriesToSave.map((e) => e.categoryId)).toEqual([BUILT_IN]);
    expect(plan.counts.archivedCategories).toBe(1);
    await app.save(plan);

    const ids = (await app.stored()).map((s) => s.id);
    const after = await landed(app, ids);
    expect(after.entries).toMatchObject([
      { id: BUILT_IN, name: FULL.name, kind: 'expense', amount: 4510, direction: 'outflow' },
    ]);
  });
});
