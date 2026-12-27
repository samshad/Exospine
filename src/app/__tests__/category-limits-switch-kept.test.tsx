/** Switching Amount and Percent while an earlier change still waits to be saved (#700). */
import { categorySeed, testCategory } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, CategoryId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const PETS = 'x-pets' as CategoryId;
type Mode = 'fixed' | 'percentage';

/** The limits page of a Budget of 1,000.00; `stored` is the limit of "Zed Pets" (cents or basis points). */
async function openLimits(mode: Mode, stored?: number) {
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
  /** Types `text` in the dialog of "Zed Pets" and presses Save, then closes it. */
  const setLimit = async (text: string) => {
    await app.user.click(screen.getByRole('button', { name: /Zed Pets/ }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Category limit' }));
    const field = dialog.getByLabelText(mode === 'fixed' ? 'Limit (CAD)' : 'Limit percent');
    await app.user.clear(field);
    await app.user.type(field, text);
    await app.user.click(dialog.getByRole('button', { name: 'Save' }));
    await app.settle();
    await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
  };
  const toOtherMode = async () => {
    const name = mode === 'fixed' ? 'Percent' : 'Amount';
    await app.user.click(screen.getByRole('radio', { name }));
    await app.settle();
  };
  const stands = async () => ({
    budgets: await app.query('SELECT limit_mode AS mode, amount FROM budgets'),
    limits: await app.query(
      'SELECT limit_amount AS amount, limit_share AS share FROM budget_category_limits',
    ),
  });
  return { ...app, setLimit, toOtherMode, stands };
}
type App = Awaited<ReturnType<typeof openLimits>>;

const raiseAmount = (app: App) =>
  app.write('amount', { sql: 'UPDATE budgets SET amount = 200000, updated_at = updated_at + 1' });

const toPercent = (share: number, amount = 100000) => ({
  budgets: [{ mode: 'percentage', amount }],
  limits: [{ amount: null, share }],
});
const toAmount = (limit: number, amount = 100000) => ({
  budgets: [{ mode: 'fixed', amount }],
  limits: [{ amount: limit, share: null }],
});

/** The switch is pressed while storage still refuses, or when it works again but nothing was retried. */
describe.each([
  ['storage still refusing', false],
  ['storage working again', true],
])('a switch pressed behind a waiting change, %s', (_name, works) => {
  const press = async (app: App) => {
    if (works) app.work();
    await app.toOtherMode();
    await app.mend();
    await app.lookAgain();
  };

  it.each([
    ['fixed', undefined, '300', toPercent(3000)],
    ['fixed', 20000, '300', toPercent(3000)],
    ['percentage', undefined, '30', toAmount(30000)],
    ['percentage', 2000, '30', toAmount(30000)],
  ] as const)('row 1, from %s, stored %s, then %s', async (mode, stored, text, expected) => {
    const app = await openLimits(mode, stored);
    app.refuse();
    await app.setLimit(text);
    await press(app);
    expect(await app.stands()).toEqual(expected);
    expect(app.unsaved()).toBe(0);
  });

  it.each([
    ['fixed', 30000, toPercent(1500, 200000)],
    ['percentage', 3000, toAmount(60000, 200000)],
  ] as const)('row 2, from %s: only the amount waits', async (mode, stored, expected) => {
    const app = await openLimits(mode, stored);
    app.refuse();
    await raiseAmount(app);
    await press(app);
    expect(await app.stands()).toEqual(expected);
    expect(app.unsaved()).toBe(0);
  });

  it.each([
    ['fixed', '300', toPercent(1500, 200000)],
    ['percentage', '30', toAmount(60000, 200000)],
  ] as const)('row 2, from %s: the amount and then %s wait', async (mode, text, expected) => {
    const app = await openLimits(mode);
    app.refuse();
    await raiseAmount(app);
    await app.setLimit(text);
    await press(app);
    expect(await app.stands()).toEqual(expected);
    expect(app.unsaved()).toBe(0);
  });
});
