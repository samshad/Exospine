// @vitest-environment node
/** `limitHeldBack` (#700): a refused limit is called unsaved, a limit that landed never is. */
import {
  type Budget,
  type BudgetId,
  type BudgetLimit,
  type CategoryId,
  type CurrencyCode,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { planDeleteBudget } from '../repositories/budget-delete-repository';
import { type LimitBasis, limitHeldBack } from '../repositories/budget-limit-writes';
import { convertAllLimits, removeLimit, upsertLimit } from '../repositories/budgets-repository';
import { listCategories } from '../repositories/categories-repository';
import {
  deleteCategoryStatements,
  getCategoryDeleteTarget,
} from '../repositories/category-delete-repository';
import { mergeCategoryStatements } from '../repositories/category-merge-statements';
import { getBinItem } from '../repositories/recently-deleted-repository';
import { restoreStatements } from '../repositories/recently-deleted-restore';
import { migrate } from '../schema/migrate';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const bid = 'bud' as BudgetId;
const food = 'food' as CategoryId;
const fun = 'fun' as CategoryId;
const CAD: LimitBasis = { limitMode: 'fixed', currency: 'CAD' as CurrencyCode };
const limit = (categoryId: CategoryId, amount: number): BudgetLimit => ({
  budgetId: bid,
  categoryId,
  limitAmount: amount as MinorUnits,
  limitShare: null,
});

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...categorySeed([food, fun].map((id) => testCategory({ id, name: id }))),
    budgetStatement(testBudget({ id: bid, amount: 40000 as Budget['amount'] })),
  ]);
};
const write = (...statements: Statement[]) => client.transaction(statements);
const save = (categoryId: CategoryId, amount: number, pressedAt: number) =>
  write(upsertLimit(limit(categoryId, amount), utcMillis(pressedAt), CAD));
const heldBack = (categoryId: CategoryId, pressedAt: number) =>
  limitHeldBack(client, { budgetId: bid, categoryId, under: CAD }, utcMillis(pressedAt));
const switchTo = (from: Budget['limitMode'], to: Budget['limitMode'], now: number) =>
  write(...convertAllLimits({ id: bid, limitMode: from }, [limit(food, 5000)], to, utcMillis(now)));
const stamp = async () =>
  (
    await client.query<{ updated_at: number }>(
      "SELECT updated_at FROM budget_category_limits WHERE category_id = 'food'",
    )
  )[0]?.updated_at;

describe('a refused limit', () => {
  // The page holds back a limit while a switch waits, and a switch goes after every limit that
  // waits (`turns.ts`), so no screen reaches this order.
  it('is told when the mode was switched away and back before the check', async () => {
    await open();
    await save(food, 5000, 10);
    await switchTo('fixed', 'percentage', 20);
    await save(food, 8000, 100);
    await switchTo('percentage', 'fixed', 110);

    expect(await heldBack(food, 100)).toBe(true);
    expect(await stamp()).toBe(12);
  });
});

describe('a limit that landed is never called unsaved', () => {
  it('after a Category merge into its Category, pressed before it and written after', async () => {
    await open();
    await save(fun, 700, 10);
    await save(food, 8000, 100);
    const planned = await mergeCategoryStatements(
      client,
      testCategory({ id: fun, name: fun }),
      testCategory({ id: food, name: food }),
      utcMillis(50),
    );
    if (!planned.ok) throw new Error('merge refused');
    await write(...planned.value);

    expect((await listCategories(client)).map((c) => c.id)).toEqual([food]);
    expect(await stamp()).toBe(101);
    expect(await heldBack(food, 100)).toBe(false);
  });

  it('after one and two mode switches', async () => {
    await open();
    await save(food, 5000, 100);
    await switchTo('fixed', 'percentage', 20);
    expect(await heldBack(food, 100)).toBe(false);
    await switchTo('percentage', 'fixed', 30);
    expect(await heldBack(food, 100)).toBe(false);
  });

  it('after a second press by a clock that was put back', async () => {
    await open();
    await save(food, 5000, 500);
    await save(food, 6000, 100);

    expect(await heldBack(food, 500)).toBe(false);
    expect(await heldBack(food, 100)).toBe(false);
  });

  it('after it was removed and typed again by a clock that was put back', async () => {
    await open();
    await save(food, 5000, 500);
    await write(...removeLimit(bid, food, utcMillis(100), 'x'));
    await save(food, 6000, 200);

    expect(await stamp()).toBe(200);
    expect(await heldBack(food, 500)).toBe(false);
  });

  it('after its Budget was deleted and restored', async () => {
    await open();
    await save(food, 5000, 500);
    const removal = await planDeleteBudget(client, bid, utcMillis(9000), 'g1');
    await write(...(removal ?? []));
    const item = await getBinItem(client, `g1:${bid}`);
    if (item === null) throw new Error('missing bin item');
    await write(...restoreStatements(item, utcMillis(9001)));

    expect(await stamp()).toBeDefined();
    expect(await heldBack(food, 500)).toBe(false);
  });

  it('after its Category was deleted and restored by a clock put back', async () => {
    await open();
    await save(food, 5000, 500);
    const all = await listCategories(client);
    const gone = all.find((category) => category.id === food);
    if (gone === undefined) throw new Error('missing category');
    const target = await getCategoryDeleteTarget(client, gone, all, []);
    await write(...deleteCategoryStatements(target, utcMillis(50), 'g1'));
    const item = await getBinItem(client, `g1:${food}`);
    if (item === null) throw new Error('missing bin item');
    await write(...restoreStatements(item, utcMillis(51)));

    expect(await stamp()).toBeGreaterThan(500);
    expect(await heldBack(food, 500)).toBe(false);
  });
});
