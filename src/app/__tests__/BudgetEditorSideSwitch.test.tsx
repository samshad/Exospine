import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, CategoryId, CivilDate } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const budget = (id: string, side: 'expense' | 'income') =>
  budgetStatement(
    testBudget({ id: id as BudgetId, name: id, side, startDate: '2026-12-01' as CivilDate }),
  );

const limit = (budgetId: string, categoryId: string) => ({
  sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
    VALUES (?, ?, 1000, NULL, 0)`,
  params: [budgetId, categoryId as CategoryId],
});

function setup(path: string, seed = [budget('food', 'expense'), limit('food', 'cat-groceries')]) {
  const c = controlledStart([...ONBOARDED, ...seed]);
  renderApp({ path, start: c.start });
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

/** The editor once it has counted its Category Limits: a person sees the number. */
const limitsShown = (count: number) =>
  screen.findByText(new RegExp(`Category Limits \\(${String(count)}\\)`));

const side = () => screen.getByRole('radiogroup', { name: 'Side' });

describe('Budget editor Side switch (story 18)', () => {
  it('asks first, with the limit count, and Keep editing leaves the Side alone', async () => {
    const user = setup('/plan/budgets/food/edit');
    await screen.findByRole('dialog', { name: 'Edit budget' });
    await limitsShown(1);
    await user.click(within(side()).getByRole('radio', { name: 'Income' }));
    const ask = await screen.findByRole('dialog', { name: 'Switch to an Income budget?' });
    expect(
      within(ask).getByText(
        'This budget has 1 Category Limit for the other Side. Review them after saving.',
      ),
    ).toBeVisible();
    await user.click(within(ask).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Switch to an Income budget?' })).toBeNull();
    });
    expect(within(side()).getByRole('radio', { name: 'Expense' })).toBeChecked();
    expect(within(side()).getByRole('radio', { name: 'Expense' })).toHaveFocus();
  });

  it('switches once confirmed, and says Limits in the plural for two or more', async () => {
    const user = setup('/plan/budgets/food/edit', [
      budget('food', 'expense'),
      limit('food', 'cat-groceries'),
      limit('food', 'cat-transport'),
    ]);
    await screen.findByRole('dialog', { name: 'Edit budget' });
    await limitsShown(2);
    await user.click(within(side()).getByRole('radio', { name: 'Income' }));
    const ask = await screen.findByRole('dialog', { name: 'Switch to an Income budget?' });
    expect(
      within(ask).getByText(/This budget has 2 Category Limits for the other Side/),
    ).toBeVisible();
    await user.click(within(ask).getByRole('button', { name: 'Switch' }));
    await waitFor(() => {
      expect(within(side()).getByRole('radio', { name: 'Income' })).toBeChecked();
    });
  });

  it('asks for an Expense switch with the Expense wording', async () => {
    const user = setup('/plan/budgets/pay/edit', [
      budget('pay', 'income'),
      limit('pay', 'cat-salary'),
    ]);
    await screen.findByRole('dialog', { name: 'Edit budget' });
    await limitsShown(1);
    await user.click(within(side()).getByRole('radio', { name: 'Expense' }));
    expect(
      await screen.findByRole('dialog', { name: 'Switch to an Expense budget?' }),
    ).toBeVisible();
  });

  it('switches at once when the Budget has no Category Limits', async () => {
    const user = setup('/plan/budgets/food/edit', [budget('food', 'expense')]);
    await screen.findByRole('dialog', { name: 'Edit budget' });
    await user.click(within(side()).getByRole('radio', { name: 'Income' }));
    expect(within(side()).getByRole('radio', { name: 'Income' })).toBeChecked();
    expect(screen.queryByRole('dialog', { name: /^Switch to/ })).toBeNull();
  });

  it('never asks on a new Budget', async () => {
    const user = setup('/plan/budgets/new', []);
    await screen.findByRole('dialog', { name: 'New budget' });
    await user.click(within(side()).getByRole('radio', { name: 'Income' }));
    expect(within(side()).getByRole('radio', { name: 'Income' })).toBeChecked();
    expect(screen.queryByRole('dialog', { name: /^Switch to/ })).toBeNull();
  });
});
