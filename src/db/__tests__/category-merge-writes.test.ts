// @vitest-environment node
import {
  type BudgetId,
  type BudgetLimit,
  buildDeleteBundle,
  type Category,
  type CategoryId,
  type EntryId,
  type LoanId,
  type MinorUnits,
  type SavedTitleId,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { getBudget, upsertLimit } from '../repositories/budgets-repository';
import { listCategories } from '../repositories/categories-repository';
import { mergeCategoryStatements } from '../repositories/category-merge-statements';
import { createEntryStatement } from '../repositories/entries-repository';
import { getLoan } from '../repositories/loans-repository';
import {
  deleteBundleStatements,
  getBinItem,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { listSavedTitles } from '../repositories/saved-titles-repository';
import { migrate } from '../schema/migrate';
import { markerRows } from '../testing/bin-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import {
  categorySeed,
  savedTitleSeed,
  testCategory,
  testSavedTitle,
} from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { seededFilters, seedReportsWith } from '../testing/saved-report-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const cid = (id: string) => id as CategoryId;
const NOW = utcMillis(50_000);
const source = testCategory({ id: cid('groceries'), name: 'Groceries' });
const srcDairy = testCategory({ id: cid('s-dairy'), name: 'Dairy', parentId: cid('groceries') });
const srcBakery = testCategory({ id: cid('s-bakery'), name: 'Bakery', parentId: cid('groceries') });
const target = testCategory({ id: cid('food'), name: 'Food' });
const tgtDairy = testCategory({
  id: cid('t-dairy'),
  name: ' dairy ',
  parentId: cid('food'),
  isArchived: true,
});
const tgtMeat = testCategory({ id: cid('t-meat'), name: 'Meat', parentId: cid('food') });
const all = [source, srcDairy, srcBakery, target, tgtDairy, tgtMeat];

const entry = (id: string, categoryId: string, subcategoryId: string | null = null) =>
  testEntry({
    id: id as EntryId,
    categoryId: cid(categoryId),
    subcategoryId: subcategoryId === null ? null : cid(subcategoryId),
  });

async function open(categories: readonly Category[] = all) {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...categorySeed(categories),
    ...savedTitleSeed([
      testSavedTitle({
        id: 'st1' as SavedTitleId,
        pattern: 'Milk',
        categoryId: cid('groceries'),
        subcategoryId: cid('s-dairy'),
      }),
      testSavedTitle({ id: 'st2' as SavedTitleId, pattern: 'Bread', categoryId: cid('groceries') }),
    ]),
    createEntryStatement(entry('e1', 'groceries', 's-dairy')),
    createEntryStatement(entry('e2', 'groceries', 's-bakery')),
    createEntryStatement(entry('e3', 'groceries')),
  ]);
}

const run = async (src: Category, tgt: Category) => {
  const built = await mergeCategoryStatements(client, src, tgt, NOW);
  if (built.ok) await client.transaction(built.value);
  return built;
};

const entryRows = () =>
  client.query<{
    id: string;
    category_id: string | null;
    subcategory_id: string | null;
    updated_at: number;
  }>('SELECT id, category_id, subcategory_id, updated_at FROM entries ORDER BY id');

describe('Category merge write', () => {
  it('moves Entries and Saved Titles, joins and moves Subcategories, and stamps every touched row', async () => {
    await open();
    expect((await run(source, target)).ok).toBe(true);

    expect(await entryRows()).toMatchObject([
      { id: 'e1', category_id: 'food', subcategory_id: 't-dairy' },
      { id: 'e2', category_id: 'food', subcategory_id: 's-bakery' },
      { id: 'e3', category_id: 'food', subcategory_id: null },
    ]);
    expect((await entryRows()).every((row) => row.updated_at >= NOW)).toBe(true);
    const titles = await listSavedTitles(client);
    expect(titles.map((t) => [t.id, t.categoryId, t.subcategoryId])).toEqual([
      ['st1', 'food', 't-dairy'],
      ['st2', 'food', null],
    ]);

    const categories = await listCategories(client);
    expect(categories.map((c) => c.id).sort()).toEqual(['food', 's-bakery', 't-dairy', 't-meat']);
    const bakery = categories.find((c) => c.id === 's-bakery');
    expect(bakery).toMatchObject({ parentId: 'food', sortOrder: 2 });
    expect(categories.find((c) => c.id === 't-dairy')?.isArchived).toBe(false);
    const stamps = await client.query<{ id: string; updated_at: number }>(
      "SELECT id, updated_at FROM categories WHERE id IN ('s-bakery', 't-dairy')",
    );
    expect(stamps.every((row) => row.updated_at >= NOW)).toBe(true);
  });

  it('writes one marker per removed Category, before its delete, and no bin item', async () => {
    await open();
    await run(source, target);

    const markers = await markerRows({ client }, 'categories');
    expect(markers.map((m) => m.row_id).sort()).toEqual(['groceries', 's-dairy']);
    expect(markers.every((m) => m.deleted_at >= NOW)).toBe(true);
    expect(await listAllBinItems(client)).toEqual([]);
  });

  it('stamps each marker from the live row, never below its updated_at + 1', async () => {
    await open();
    await client.transaction([
      {
        sql: 'UPDATE categories SET updated_at = ? WHERE id = ?',
        params: [NOW + 500, 'groceries'],
      },
    ]);
    await run(source, target);
    const markers = await markerRows({ client }, 'categories');
    expect(markers.find((m) => m.row_id === 'groceries')?.deleted_at).toBe(NOW + 501);
  });

  it('merges a Subcategory across parents with a pair rewrite and removes only it', async () => {
    await open();
    await run(srcDairy, tgtMeat);

    expect(await entryRows()).toMatchObject([
      { id: 'e1', category_id: 'food', subcategory_id: 't-meat' },
      { id: 'e2', category_id: 'groceries', subcategory_id: 's-bakery' },
      { id: 'e3', category_id: 'groceries', subcategory_id: null },
    ]);
    expect((await listSavedTitles(client)).find((t) => t.id === 'st1')).toMatchObject({
      categoryId: 'food',
      subcategoryId: 't-meat',
    });
    expect((await markerRows({ client }, 'categories')).map((m) => m.row_id)).toEqual(['s-dairy']);
  });

  it('remaps a live Saved Report, a binned one and the remembered Custom Report on a main merge, each id once', async () => {
    await open();
    await seedReportsWith((s) => client.transaction(s), {
      categoryIds: [cid('groceries'), cid('food')],
    });

    await run(source, target);

    const held = await seededFilters(client);
    expect(held.live.categoryIds).toEqual(['food']);
    expect(held.bin.categoryIds).toEqual(['food']);
    expect(held.last.categoryIds).toEqual(['food']);
  });

  it('moves a Saved Report filter with a Subcategory merged across parents', async () => {
    await open();
    await seedReportsWith((s) => client.transaction(s), {
      categoryIds: [cid('groceries')],
      subcategoryIds: [cid('s-dairy')],
    });

    await run(srcDairy, tgtMeat);

    const held = await seededFilters(client);
    for (const filter of [held.live, held.bin, held.last]) {
      expect(filter.categoryIds).toEqual(['food']);
      expect(filter.subcategoryIds).toEqual(['t-meat']);
    }
  });

  it('moves a Loan counted Category and a binned Loan with it, and leaves other Loans alone', async () => {
    await open();
    const counted = testLoan({ id: 'l1' as LoanId, countedCategoryId: cid('groceries') });
    const elsewhere = testLoan({ id: 'l2' as LoanId, countedCategoryId: cid('t-meat') });
    const binnedLoan = testLoan({ id: 'l3' as LoanId, countedCategoryId: cid('groceries') });
    const binnedRow = entry('e-loan', 'groceries');
    await client.transaction([loanStatement(counted), loanStatement(elsewhere)]);
    await client.transaction(
      deleteBundleStatements(
        buildDeleteBundle(
          [{ type: 'loan', loan: binnedLoan, entries: [binnedRow] }],
          utcMillis(5000),
          'g-loan',
        ),
      ),
    );

    await run(source, target);

    expect((await getLoan(client, counted.id))?.loan.countedCategoryId).toBe('food');
    expect((await getLoan(client, elsewhere.id))?.loan.countedCategoryId).toBe('t-meat');
    const stamp = await client.query<{ updated_at: number }>(
      "SELECT updated_at FROM loans WHERE id = 'l1'",
    );
    expect(stamp[0]?.updated_at).toBeGreaterThanOrEqual(NOW);
    const item = (await listAllBinItems(client)).find((i) => i.itemType === 'loan');
    expect(item?.payload).toMatchObject({
      type: 'loan',
      loan: { countedCategoryId: 'food' },
      entries: [{ categoryId: 'food' }],
    });
    expect(item?.categoryIds).toEqual(['food']);
  });

  it('moves a Loan interest Category, its payments and a binned Loan with it', async () => {
    await open();
    const live = testLoan({ id: 'l1' as LoanId, interestCategoryId: cid('groceries') });
    const binned = testLoan({ id: 'l2' as LoanId, interestCategoryId: cid('groceries') });
    await client.transaction([
      loanStatement(live),
      createEntryStatement(entry('e-int', 'groceries')),
      {
        sql: `UPDATE entries SET kind = 'loan-payment', loan_id = 'l1', loan_interest_amount = 1
          WHERE id = 'e-int'`,
      },
      ...deleteBundleStatements(
        buildDeleteBundle([{ type: 'loan', loan: binned, entries: [] }], utcMillis(5000), 'g-int'),
      ),
    ]);

    await run(source, target);

    expect((await getLoan(client, live.id))?.loan.interestCategoryId).toBe('food');
    expect(await client.query("SELECT category_id FROM entries WHERE id = 'e-int'")).toEqual([
      { category_id: 'food' },
    ]);
    const item = (await listAllBinItems(client)).find((i) => i.itemType === 'loan');
    expect(item?.payload).toMatchObject({ loan: { interestCategoryId: 'food' } });
    expect(item?.categoryIds).toEqual(['food']);
  });

  it('rewrites Recently Deleted Entries without adding an item', async () => {
    await open();
    const binned = entry('e9', 'groceries', 's-dairy');
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry: binned, categoryName: 'Groceries' }],
      utcMillis(5000),
      'g9',
    );
    await client.transaction(deleteBundleStatements(bundle));
    const before = await listAllBinItems(client);

    await run(source, target);

    const after = await listAllBinItems(client);
    expect(after).toHaveLength(before.length);
    const item = await getBinItem(client, before[0]?.id ?? '');
    expect(item?.categoryIds).toEqual(['food', 't-dairy']);
    expect(item?.payload).toMatchObject({
      type: 'entry',
      entry: { categoryId: 'food', subcategoryId: 't-dairy' },
    });
    expect(item?.title).toBe('Food');
    expect(item?.updatedAt).toBeGreaterThanOrEqual(NOW);
  });

  it('re-parents a deleted Subcategory of the source in Recently Deleted onto the target', async () => {
    await open();
    const deletedSub = testCategory({
      id: cid('s-gone'),
      name: 'Gone',
      parentId: cid('groceries'),
    });
    const bundle = buildDeleteBundle(
      [{ type: 'category', category: deletedSub, subcategories: [], savedTitles: [], limits: [] }],
      utcMillis(5000),
      'g8',
    );
    await client.transaction(deleteBundleStatements(bundle));
    const before = await listAllBinItems(client);

    await run(source, target);

    const after = await listAllBinItems(client);
    expect(after).toHaveLength(before.length);
    const item = await getBinItem(client, before[0]?.id ?? '');
    expect(item?.payload).toMatchObject({ type: 'category', category: { parentId: 'food' } });
  });

  it('refuses on fresh rows and changes nothing', async () => {
    await open();
    await client.transaction([
      { sql: 'UPDATE categories SET is_archived = 1 WHERE id = ?', params: ['food'] },
    ]);
    const before = await client.query('SELECT * FROM categories ORDER BY id');
    const built = await run(source, { ...target, isArchived: false });

    expect(built).toEqual({ ok: false, error: 'target-archived' });
    expect(await client.query('SELECT * FROM categories ORDER BY id')).toEqual(before);
    expect(await markerRows({ client }, 'categories')).toEqual([]);
    expect((await entryRows()).every((row) => row.category_id === 'groceries')).toBe(true);
  });

  it('refuses a Category deleted meanwhile as missing', async () => {
    await open([target, tgtMeat]);
    expect(await run(source, target)).toEqual({ ok: false, error: 'missing' });
  });

  it('changes nothing when the batch fails', async () => {
    await open();
    const built = await mergeCategoryStatements(client, source, target, NOW);
    if (!built.ok) throw new Error('expected a merge');
    const failing = [...built.value, { sql: 'DELETE FROM no_such_table', params: [] }];
    await expect(client.transaction(failing)).rejects.toThrow();

    expect((await listCategories(client)).map((c) => c.id)).toHaveLength(6);
    expect(await markerRows({ client }, 'categories')).toEqual([]);
    expect((await entryRows()).every((row) => row.category_id === 'groceries')).toBe(true);
  });

  describe('Budgets', () => {
    const bid = (id: string) => id as BudgetId;
    const fixed = (budget: string, category: string, amount: number): BudgetLimit => ({
      budgetId: bid(budget),
      categoryId: cid(category),
      limitAmount: amount as MinorUnits,
      limitShare: null,
    });
    const percent = (budget: string, category: string, share: number): BudgetLimit => ({
      budgetId: bid(budget),
      categoryId: cid(category),
      limitAmount: null,
      limitShare: share,
    });
    const seedBudget = async (
      id: string,
      limits: readonly BudgetLimit[],
      over: Parameters<typeof testBudget>[0] = {},
    ) => {
      await client.transaction([
        budgetStatement(testBudget({ id: bid(id), amount: 100000 as MinorUnits, ...over })),
        ...limits.map((limit) => upsertLimit(limit, utcMillis(100))),
      ]);
    };
    const limitsOf = async (id: string) =>
      ((await getBudget(client, bid(id)))?.limits ?? []).map((l) => [
        l.categoryId,
        l.limitAmount ?? `${String(l.limitShare)}bp`,
      ]);

    it('adds the source limits to the target and joined Subcategories, and removes them with markers and no bin item', async () => {
      await open();
      await seedBudget('b1', [
        fixed('b1', 'groceries', 3000),
        fixed('b1', 'food', 2000),
        fixed('b1', 's-dairy', 400),
        fixed('b1', 't-dairy', 100),
        fixed('b1', 's-bakery', 250),
        fixed('b1', 't-meat', 70),
      ]);
      await run(source, target);

      expect(await limitsOf('b1')).toEqual([
        ['food', 5000],
        ['s-bakery', 250],
        ['t-dairy', 500],
        ['t-meat', 70],
      ]);
      const markers = await markerRows({ client }, 'budget_category_limits');
      expect(markers.map((m) => m.row_id)).toEqual(['b1:groceries', 'b1:s-dairy']);
      expect(markers.every((m) => m.deleted_at >= NOW)).toBe(true);
      expect(await listAllBinItems(client)).toEqual([]);
    });

    it('hands a limit to a target that had none, and leaves other Budgets alone', async () => {
      await open();
      await seedBudget('b1', [fixed('b1', 'groceries', 3000), fixed('b1', 's-dairy', 400)]);
      await seedBudget('b2', [fixed('b2', 'food', 900)]);
      await run(source, target);

      expect(await limitsOf('b1')).toEqual([
        ['food', 3000],
        ['t-dairy', 400],
      ]);
      expect(await limitsOf('b2')).toEqual([['food', 900]]);
      const stamp = await client.query<{ updated_at: number }>(
        "SELECT updated_at FROM budget_category_limits WHERE budget_id = 'b2'",
      );
      expect(stamp[0]?.updated_at).toBe(100);
    });

    it('recomputes a moved Subcategory share against the new parent, and sums joined ones', async () => {
      await open();
      await seedBudget(
        'p1',
        [
          percent('p1', 'groceries', 5000),
          percent('p1', 'food', 2500),
          percent('p1', 's-bakery', 2000),
          percent('p1', 's-dairy', 4000),
          percent('p1', 't-dairy', 1000),
        ],
        { limitMode: 'percentage' },
      );
      await run(source, target);

      // food: 50,000 + 25,000 = 75,000. Bakery 20% of 50,000 = 10,000 is 13.33% of 75,000.
      // Dairy 20,000 + 7,500 = 27,500 is 36.67% of 75,000.
      expect(await limitsOf('p1')).toEqual([
        ['food', '7500bp'],
        ['s-bakery', '1333bp'],
        ['t-dairy', '3667bp'],
      ]);
    });

    it('caps a moved Subcategory share at 1000%', async () => {
      await open();
      await seedBudget('p2', [percent('p2', 'food', 100), percent('p2', 's-bakery', 5000)], {
        limitMode: 'percentage',
      });
      await run(source, target);

      // 50% of 100,000 is 50,000, which is 5000% of food's 1,000.
      expect(await limitsOf('p2')).toEqual([
        ['food', '100bp'],
        ['s-bakery', '100000bp'],
      ]);
    });

    it('follows the Category lists: moves the id, and drops it when the target is listed', async () => {
      await open();
      await seedBudget('l1', [], {
        includedCategoryIds: [cid('groceries'), cid('s-dairy'), cid('t-meat')],
        excludedCategoryIds: [cid('s-bakery')],
      });
      await seedBudget('l2', [], {
        includedCategoryIds: [cid('groceries'), cid('food')],
        excludedCategoryIds: [],
      });
      await run(source, target);

      expect((await getBudget(client, bid('l1')))?.budget).toMatchObject({
        includedCategoryIds: ['food', 't-dairy', 't-meat'],
        excludedCategoryIds: ['s-bakery'],
      });
      expect((await getBudget(client, bid('l2')))?.budget).toMatchObject({
        includedCategoryIds: ['food'],
      });
    });

    it('merges a Subcategory into another: limits add up and the lists follow', async () => {
      await open();
      await seedBudget('s1', [fixed('s1', 's-dairy', 400), fixed('s1', 't-meat', 70)], {
        includedCategoryIds: [cid('s-dairy')],
      });
      await run(srcDairy, tgtMeat);

      expect(await limitsOf('s1')).toEqual([['t-meat', 470]]);
      expect((await getBudget(client, bid('s1')))?.budget.includedCategoryIds).toEqual(['t-meat']);
      expect((await markerRows({ client }, 'budget_category_limits')).map((m) => m.row_id)).toEqual(
        ['s1:s-dairy'],
      );
    });

    it('rewrites a Recently Deleted Budget: lists, limits and the id list; keeps a deleted Category limits', async () => {
      await open();
      const budget = testBudget({
        id: bid('d1'),
        includedCategoryIds: [cid('groceries')],
        excludedCategoryIds: [cid('s-dairy')],
      });
      const deletedSub = testCategory({
        id: cid('s-gone'),
        name: 'Gone',
        parentId: cid('groceries'),
      });
      const goneLimit = fixed('d1', 's-gone', 55);
      const bundle = buildDeleteBundle(
        [
          {
            type: 'budget',
            budget,
            limits: [fixed('d1', 'groceries', 3000), fixed('d1', 'food', 2000)],
            manualEntryIds: [],
            excludedEntryIds: [],
          },
          {
            type: 'category',
            category: deletedSub,
            subcategories: [],
            savedTitles: [],
            limits: [goneLimit],
          },
        ],
        utcMillis(5000),
        'g7',
      );
      await client.transaction(deleteBundleStatements(bundle));
      await run(source, target);

      expect((await getBinItem(client, 'g7:d1'))?.payload).toMatchObject({
        type: 'budget',
        budget: { includedCategoryIds: ['food'], excludedCategoryIds: ['t-dairy'] },
        limits: [fixed('d1', 'food', 5000)],
      });
      expect((await getBinItem(client, 'g7:d1'))?.categoryIds).toEqual(['food', 't-dairy']);
      expect((await getBinItem(client, 'g7:s-gone'))?.payload).toMatchObject({
        type: 'category',
        category: { parentId: 'food' },
        limits: [goneLimit],
      });
    });
  });
});
