/** A Budget and a Category with a Category Limit, both deleted: what comes back (#700). */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  deleteCategory,
  limitRow,
  openPlan,
  PETS,
  restore,
  stored,
  type App,
} from './helpers/limit-restore';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

async function deleteBudget(app: App) {
  await app.go('/plan/budgets/b-1/edit');
  await app.user.click(await screen.findByRole('button', { name: 'Delete' }));
  await app.settle();
}

it('a Category with a limit in a deleted Budget cannot be deleted', async () => {
  const app = await openPlan({}, [limitRow(PETS, 30000, null)]);
  await deleteBudget(app);
  await app.go(`/settings/categories/${PETS}`);
  await app.user.click(await screen.findByRole('button', { name: 'Delete' }));
  await app.settle();
  expect(await app.query(`SELECT id FROM categories WHERE id = '${PETS}'`)).toHaveLength(1);
});

it('a Category whose limit’s Budget is gone comes back without the limit', async () => {
  const app = await openPlan({}, [limitRow(PETS, 30000, null)]);
  await deleteCategory(app, PETS);
  await deleteBudget(app);
  await restore(app, 'Recently Deleted', 'Zed Pets');
  expect(await app.query(`SELECT id FROM categories WHERE id = '${PETS}'`)).toHaveLength(1);
  expect(await stored(app)).toEqual([]);
  expect(screen.queryByRole('listitem', { name: 'Zed Pets' })).toBeNull();
  expect(app.unsaved()).toBe(0);
});

it('a limit of a Category deleted before is not in the Budget item', async () => {
  const app = await openPlan({}, [limitRow(PETS, 30000, null)]);
  await deleteCategory(app, PETS);
  await deleteBudget(app);
  await restore(app, 'Recently Deleted', 'Zed Plan');
  await restore(app, 'Recently Deleted', 'Zed Pets');
  expect(await stored(app)).toEqual([
    { category_id: PETS, limit_amount: 30000, limit_share: null },
  ]);
});
