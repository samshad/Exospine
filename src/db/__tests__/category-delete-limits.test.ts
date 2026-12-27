// @vitest-environment node
import {
  type BudgetId,
  type BudgetLimit,
  type CategoryId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { getBudget, upsertLimit } from '../repositories/budgets-repository';
import { listCategories } from '../repositories/categories-repository';
import {
  deleteCategoryStatements,
  getCategoryDeleteTarget,
} from '../repositories/category-delete-repository';
import { getBinItem } from '../repositories/recently-deleted-repository';
import { restoreStatements } from '../repositories/recently-deleted-restore';
import { listSavedTitles } from '../repositories/saved-titles-repository';
import { migrate } from '../schema/migrate';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { markerRows } from '../testing/bin-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const cid = (id: string) => id as CategoryId;
const bid = 'bud' as BudgetId;
const food = testCategory({ id: cid('food'), name: 'Food' });
const snacks = testCategory({ id: cid('snacks'), name: 'Snacks', parentId: cid('food') });
const fuel = testCategory({ id: cid('fuel'), name: 'Fuel' });
const limit = (categoryId: string, amount: number): BudgetLimit => ({
  budgetId: bid,
  categoryId: cid(categoryId),
  limitAmount: amount as MinorUnits,
  limitShare: null,
});

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...categorySeed([food, snacks, fuel]),
    budgetStatement(testBudget({ id: bid })),
    upsertLimit(limit('food', 5000), utcMillis(100)),
    upsertLimit(limit('snacks', 700), utcMillis(100)),
    upsertLimit(limit('fuel', 900), utcMillis(100)),
  ]);
};
const deleteFood = async () => {
  const categories = await listCategories(client);
  const target = await getCategoryDeleteTarget(
    client,
    food,
    categories,
    await listSavedTitles(client),
  );
  await client.transaction(deleteCategoryStatements(target, utcMillis(9000), 'g1'));
};
const limitKeys = async () => (await getBudget(client, bid))?.limits.map((l) => l.categoryId) ?? [];
const undo = async () => {
  const item = await getBinItem(client, 'g1:food');
  if (item === null) throw new Error('missing bin item');
  await client.transaction(restoreStatements(item, utcMillis(5000)));
};

describe('Category delete carries its limits', () => {
  it('removes the limits on the Category and its Subcategories, with a marker each, and keeps the rest', async () => {
    await open();
    await deleteFood();

    expect(await limitKeys()).toEqual(['fuel']);
    expect(await markerRows({ client }, 'budget_category_limits')).toEqual([
      { row_id: 'bud:food', deleted_at: 9000 },
      { row_id: 'bud:snacks', deleted_at: 9000 },
    ]);
    const item = await getBinItem(client, 'g1:food');
    expect(item?.payload).toMatchObject({
      type: 'category',
      limits: [limit('food', 5000), limit('snacks', 700)],
    });
  });

  it('writes nothing, limits included, when the batch fails', async () => {
    await open();
    const target = await getCategoryDeleteTarget(client, food, await listCategories(client), []);
    const failing = [
      ...deleteCategoryStatements(target, utcMillis(9000), 'g1'),
      { sql: 'INSERT INTO no_such_table VALUES (1)', params: [] },
    ];
    await expect(client.transaction(failing)).rejects.toBeDefined();

    expect(await limitKeys()).toEqual(['food', 'fuel', 'snacks']);
    expect(await markerRows({ client }, 'budget_category_limits')).toEqual([]);
  });

  it('restore brings the limits back while their Budget is live', async () => {
    await open();
    await deleteFood();
    await undo();

    expect(await limitKeys()).toEqual(['food', 'fuel', 'snacks']);
    expect((await getBudget(client, bid))?.limits).toEqual([
      limit('food', 5000),
      limit('fuel', 900),
      limit('snacks', 700),
    ]);
    const stamps = await client.query<{ updated_at: number }>(
      "SELECT updated_at FROM budget_category_limits WHERE category_id = 'food'",
    );
    expect(stamps[0]?.updated_at).toBeGreaterThan(9000);
  });

  it('restore leaves a limit out once its Budget is gone', async () => {
    await open();
    await deleteFood();
    await client.transaction([
      { sql: 'DELETE FROM budget_category_limits', params: [] },
      { sql: 'DELETE FROM budgets', params: [] },
    ]);
    await undo();

    expect(await client.query('SELECT * FROM budget_category_limits')).toEqual([]);
    expect((await listCategories(client)).map((c) => c.id).sort()).toEqual([
      'food',
      'fuel',
      'snacks',
    ]);
  });

  it('restore leaves a Subcategory limit out when the Subcategory stays out', async () => {
    await open();
    const target = await getCategoryDeleteTarget(client, snacks, await listCategories(client), []);
    await client.transaction(deleteCategoryStatements(target, utcMillis(9000), 'g1'));
    await client.transaction([{ sql: "DELETE FROM categories WHERE id = 'food'", params: [] }]);
    const item = await getBinItem(client, 'g1:snacks');
    if (item === null) throw new Error('missing bin item');
    await client.transaction(restoreStatements(item, utcMillis(5000)));

    expect(await limitKeys()).toEqual(['food', 'fuel']);
  });

  it('restore keeps a limit that was set again meanwhile', async () => {
    await open();
    await deleteFood();
    await client.transaction([
      ...categorySeed([testCategory({ id: cid('food'), name: 'Food' })]),
      upsertLimit(limit('food', 1234), utcMillis(9500)),
    ]);
    await undo();

    const food = (await getBudget(client, bid))?.limits.find((l) => l.categoryId === 'food');
    expect(food?.limitAmount).toBe(1234);
  });
});
