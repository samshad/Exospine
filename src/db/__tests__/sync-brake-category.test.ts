/** Plan §4, `keepItems`: "A kept Budget or Category gets its Category Limits back." */
import { afterEach, describe, expect, it } from 'vitest';

import {
  type BudgetId,
  type BudgetLimit,
  type CategoryId,
  type MinorUnits,
  utcMillis,
} from '@/domain';

import { upsertLimit } from '../repositories/budgets-repository';
import { listCategories } from '../repositories/categories-repository';
import {
  deleteCategoryStatements,
  getCategoryDeleteTarget,
} from '../repositories/category-delete-repository';
import { listSavedTitles } from '../repositories/saved-titles-repository';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { createWorld, type Device } from './helpers/sync-devices';
import { behindBack, noticeKinds, removedElsewhere } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

const food = testCategory({ id: 'food' as CategoryId, name: 'Food' });
const snacks = testCategory({ id: 'snacks' as CategoryId, name: 'Snacks', parentId: food.id });
const limit = (categoryId: CategoryId, amount: number): BudgetLimit => ({
  budgetId: 'bud' as BudgetId,
  categoryId,
  limitAmount: amount as MinorUnits,
  limitShare: null,
});

async function deleteFood(device: Device) {
  const { client } = device.database;
  const target = await getCategoryDeleteTarget(
    client,
    food,
    await listCategories(client),
    await listSavedTitles(client),
  );
  await device.save('category:delete', deleteCategoryStatements(target, utcMillis(9000), 'g1'));
}

const stored = async (device: Device) => ({
  categories: await device.query(
    `SELECT id FROM categories WHERE id IN ('food', 'snacks') ORDER BY id`,
  ),
  limits: await device.query(
    'SELECT category_id, limit_amount FROM budget_category_limits ORDER BY category_id',
  ),
  binned: await device.query('SELECT id FROM recently_deleted'),
});

describe('§4 Keep them, for a Category', () => {
  it('brings it and its Category Limits back on both Devices', async () => {
    const { a, b } = await removedElsewhere(world, 22, 21, [
      ...categorySeed([food, snacks]),
      budgetStatement(testBudget({ id: 'bud' as BudgetId })),
      upsertLimit(limit(food.id, 5000), utcMillis(100)),
      upsertLimit(limit(snacks.id, 700), utcMillis(100)),
    ]);
    await behindBack(b, async () => {
      await deleteFood(a);
      await a.quiet();
    });
    expect((await stored(a)).limits).toEqual([]);
    await b.check();
    expect(noticeKinds(b)).toEqual(['brake']);

    expect(await b.database.sync.keepItems()).toEqual({ kind: 'done' });
    await world.settle();

    for (const device of [a, b]) {
      expect(await stored(device)).toEqual({
        categories: [{ id: 'food' }, { id: 'snacks' }],
        limits: [
          { category_id: 'food', limit_amount: 5000 },
          { category_id: 'snacks', limit_amount: 700 },
        ],
        binned: [],
      });
    }
  });
});
