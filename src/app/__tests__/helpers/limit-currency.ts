/** A Budget of 400.00 CAD with one Category Limit, its currency changed in the Budget form. */
import { accountStatement, categorySeed, testAccount, testCategory } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { AccountId, Budget, BudgetId, CategoryId, CurrencyCode } from '@/domain';
import { screen, within } from '@testing-library/react';

import { openKeptApp } from './kept-app';

export const PETS = 'x-pets' as CategoryId;

const limitRow = (amount: number | null, share: number | null) => ({
  sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
    VALUES ('b-1', ?, ?, ?, 0)`,
  params: [PETS, amount, share],
});

/** Opens the Category limits page of "Zed Plan", which counts all Categories. */
export async function openPlan(
  amount: number | null,
  share: number | null = null,
  overrides: Partial<Budget> = {},
) {
  // An Account of each currency, so the Budget editor offers it.
  const accounts = (['CAD', 'USD', 'JPY', 'KWD'] as const).map((code) =>
    accountStatement(
      testAccount({ id: code as AccountId, name: code, currency: code as CurrencyCode }),
    ),
  );
  const app = await openKeptApp('/plan/budgets/b-1/limits', [
    ...accounts,
    ...categorySeed([testCategory({ id: PETS, name: 'Zed Pets', sortOrder: 20 })]),
    budgetStatement(
      testBudget({
        id: 'b-1' as BudgetId,
        name: 'Zed Plan',
        amount: 40000 as Budget['amount'],
        includedCategoryIds: [],
        ...overrides,
      }),
    ),
    limitRow(amount, share),
  ]);
  await screen.findByRole('heading', { name: 'Category limits' });
  return app;
}
export type App = Awaited<ReturnType<typeof openPlan>>;

/** The limit as stored, with its stamp. */
export const storedLimit = async (app: App) =>
  (
    await app.query(
      'SELECT limit_amount, limit_share, updated_at FROM budget_category_limits ORDER BY category_id',
    )
  )[0];

export const storedCurrency = async (app: App) =>
  (await app.query('SELECT currency FROM budgets'))[0]?.currency;

async function editorDialog(app: App) {
  await app.go('/plan/budgets/b-1/edit');
  return within(await screen.findByRole('dialog', { name: 'Edit budget' }));
}

/** Picks the currency, types the Budget amount again (yen take no decimals) and presses Save. */
export async function changeCurrency(app: App, code: string, amountText: string) {
  const dialog = await editorDialog(app);
  const pills = within(dialog.getByRole('radiogroup', { name: 'Currency' }));
  await app.user.click(pills.getByRole('radio', { name: code }));
  const amount = dialog.getByRole('textbox', { name: /amount/i });
  await app.user.clear(amount);
  await app.user.type(amount, amountText);
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
}

/** A save of the Budget that changes its name only. */
export async function rename(app: App, name: string) {
  const dialog = await editorDialog(app);
  const field = dialog.getByRole('textbox', { name: /name/i });
  await app.user.clear(field);
  await app.user.type(field, name);
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
}

/** Types `text` over the limit of "Zed Pets", presses Save and leaves the dialog. */
export async function typeLimit(app: App, text: string) {
  await app.go('/plan/budgets/b-1/limits');
  await app.user.click(await screen.findByRole('button', { name: /Zed Pets/ }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Category limit' }));
  const field = dialog.getByRole('textbox');
  await app.user.clear(field);
  await app.user.type(field, text);
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
  const cancel = screen.queryByRole('button', { name: 'Cancel' });
  if (cancel !== null) await app.user.click(cancel);
  await app.settle();
}
