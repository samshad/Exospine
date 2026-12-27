import { categorySeed, testCategory } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, CategoryId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';

import { openKeptApp } from './kept-app';

export const PETS = 'x-pets' as CategoryId;
export const NOT_SAVED = "Couldn't save Zed Pets. Nothing was changed.";
type Mode = 'fixed' | 'percentage';

/**
 * The limits page of a CAD Budget of 1,000.00; `stored` is the limit of "Zed Pets" (cents or basis
 * points). The dialog helpers leave the dialog open.
 */
export async function openLimitsApp(mode: Mode = 'fixed', stored?: number) {
  const budget = testBudget({
    id: 'b-1' as BudgetId,
    amount: 100000 as MinorUnits,
    includedCategoryIds: [PETS],
    limitMode: mode,
  });
  const app = await openKeptApp('/plan/budgets/b-1/limits', [
    ...categorySeed([testCategory({ id: PETS, name: 'Zed Pets' })]),
    budgetStatement(budget),
    ...(stored === undefined
      ? []
      : [
          {
            sql: `INSERT INTO budget_category_limits
              (budget_id, category_id, limit_amount, limit_share, updated_at)
              VALUES ('b-1', ?, ?, ?, 0)`,
            params: [PETS, mode === 'fixed' ? stored : null, mode === 'percentage' ? stored : null],
          },
        ]),
  ]);
  await screen.findByRole('button', { name: /Zed Pets/ });
  const openDialog = async () => {
    await app.user.click(screen.getByRole('button', { name: /Zed Pets/ }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Category limit' }));
    const field = () => dialog.getByRole('textbox');
    const save = () => dialog.getByRole('button', { name: 'Save' });
    const type = async (text: string) => {
      await app.user.clear(field());
      await app.user.type(field(), text);
    };
    const press = async (name: 'Save' | 'Cancel' | 'Remove limit') => {
      await app.user.click(dialog.getByRole('button', { name }));
      await app.settle();
    };
    return { dialog, field, save, type, press };
  };
  /** Types `text`, presses Save and closes a dialog that stayed open. */
  const setLimit = async (text: string) => {
    const open = await openDialog();
    await open.type(text);
    await open.press('Save');
    if (screen.queryByRole('dialog') !== null) await open.press('Cancel');
  };
  const removeLimit = async () => {
    await (await openDialog()).press('Remove limit');
    return screen.findByRole('button', { name: 'Undo' });
  };
  const pressMode = async (name: 'Percent' | 'Amount') => {
    await app.user.click(screen.getByRole('radio', { name }));
    await app.settle();
  };
  const stands = async () => ({
    budgets: await app.query('SELECT limit_mode AS mode, currency FROM budgets'),
    limits: await app.query(
      'SELECT limit_amount AS amount, limit_share AS share FROM budget_category_limits',
    ),
  });
  return { ...app, openDialog, setLimit, removeLimit, pressMode, stands };
}

/** What `stands` gives: one limit, as an amount or as a share. */
export const asAmount = (limit: number | null, currency = 'CAD') => ({
  budgets: [{ mode: 'fixed', currency }],
  limits: limit === null ? [] : [{ amount: limit, share: null }],
});
export const asShare = (share: number | null, currency = 'CAD') => ({
  budgets: [{ mode: 'percentage', currency }],
  limits: share === null ? [] : [{ amount: null, share }],
});
