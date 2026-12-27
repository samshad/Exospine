/** A Category with a Category Limit is deleted, the Budget changes, then the Category comes back. */
import { accountStatement, categorySeed, testAccount, testCategory } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { AccountId, Budget, BudgetId, CategoryId, CurrencyCode } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';

import { openKeptApp } from './kept-app';

export const PETS = 'x-pets' as CategoryId;
export const FOOD = 'x-food' as CategoryId;
export const COFFEE = 'x-coffee' as CategoryId;
export type Way = 'Undo' | 'Recently Deleted';

export const limitRow = (categoryId: string, amount: number | null, share: number | null) => ({
  sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
    VALUES ('b-1', ?, ?, ?, 0)`,
  params: [categoryId, amount, share],
});

/**
 * Budget "Zed Plan" of 400.00 that counts all Categories: one that a Budget names in its list
 * cannot be deleted.
 */
export async function openPlan(
  overrides: Partial<Budget>,
  limits: readonly ReturnType<typeof limitRow>[],
) {
  const app = await openKeptApp('/plan/budgets/b-1/limits', [
    // A USD Account, so the Budget editor offers the currency.
    accountStatement(
      testAccount({ id: 'USD' as AccountId, name: 'USD', currency: 'USD' as CurrencyCode }),
    ),
    ...categorySeed([
      testCategory({ id: PETS, name: 'Zed Pets', sortOrder: 20 }),
      testCategory({ id: FOOD, name: 'Zed Food', sortOrder: 21 }),
      testCategory({ id: COFFEE, name: 'Zed Coffee', parentId: FOOD }),
    ]),
    budgetStatement(
      testBudget({
        id: 'b-1' as BudgetId,
        name: 'Zed Plan',
        amount: 40000 as Budget['amount'],
        includedCategoryIds: [],
        ...overrides,
      }),
    ),
    ...limits,
  ]);
  await screen.findByRole('heading', { name: 'Category limits' });
  return app;
}
export type App = Awaited<ReturnType<typeof openPlan>>;

export const stored = (app: App) =>
  app.query(
    `SELECT category_id, limit_amount, limit_share FROM budget_category_limits
      ORDER BY category_id`,
  );

export async function deleteCategory(app: App, id: CategoryId) {
  await app.go(`/settings/categories/${id}`);
  await app.user.click(await screen.findByRole('button', { name: 'Delete' }));
  await screen.findByText(/categor(y|ies) deleted/i);
  await app.go('/plan/budgets/b-1/limits');
  await screen.findByRole('heading', { name: 'Category limits' });
}

export async function switchTo(app: App, mode: 'Amount' | 'Percent') {
  await app.user.click(screen.getByRole('radio', { name: mode }));
  const value = mode === 'Amount' ? 'fixed' : 'percentage';
  await waitFor(async () => {
    const rows = await app.query('SELECT limit_mode FROM budgets');
    if (rows[0]?.limit_mode !== value) throw new Error('not switched yet');
  });
  await app.settle();
}

export async function restore(app: App, way: Way, title: string) {
  if (way === 'Undo') {
    await app.user.click(screen.getByRole('button', { name: 'Undo' }));
  } else {
    await app.go('/settings/recently-deleted');
    const item = await screen.findByRole('listitem', { name: title });
    await app.user.click(within(item).getByRole('button', { name: 'Restore' }));
  }
  await app.settle();
}

/** What the limit dialog of one Category starts with. */
export async function dialogDraft(app: App, name: RegExp) {
  await app.user.click(screen.getByRole('button', { name }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Category limit' }));
  return { dialog, draft: dialog.getByRole<HTMLInputElement>('textbox').value };
}
