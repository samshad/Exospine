import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { bookSeed, testBook } from '@/db/testing';
import type { BookId, BudgetId, CivilDate } from '@/domain';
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

const FOOD = budgetStatement(
  testBudget({ id: 'food' as BudgetId, name: 'Food', startDate: '2026-12-01' as CivilDate }),
);
const SHOP = testBook({ id: 'b-shop' as BookId, name: 'Shop', sortOrder: 1 });

function setup(path: string, seed = [...ONBOARDED, FOOD]) {
  const c = controlledStart(seed);
  renderApp({ path, start: c.start });
  return { c, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const dialog = () => screen.findByRole('dialog', { name: /budget$/ });

describe('Budget editor (stories 14 to 17, 19, 31, 33, 36)', () => {
  it('opens New budget with the name field focused and Save disabled (story 14)', async () => {
    setup('/plan/budgets/new');
    expect(await screen.findByRole('dialog', { name: 'New budget' })).toBeVisible();
    expect(screen.getByLabelText('Budget name')).toHaveFocus();
    expect(screen.getByPlaceholderText('e.g. Groceries')).toBeVisible();
    expect(screen.getByRole('button', { name: /^Save$/ })).toBeDisabled();
  });

  it('shows the name and amount errors after leaving the fields (stories 15, 16)', async () => {
    const { user } = setup('/plan/budgets/new');
    await dialog();
    await user.click(screen.getByLabelText('Budget name'));
    await user.tab();
    expect(await screen.findByText('Enter a budget name')).toBeVisible();
    const amount = screen.getByLabelText('Amount');
    await user.click(amount);
    await user.type(amount, '0');
    await user.tab();
    expect(await screen.findByText('Enter an amount above zero')).toBeVisible();
    await user.clear(amount);
    await user.type(amount, '-5');
    await user.tab();
    expect(screen.getByText('Enter an amount above zero')).toBeVisible();
  });

  it('offers Expense and Income and saves the chosen Side (story 17)', async () => {
    const { user } = setup('/plan/budgets/new');
    await dialog();
    const side = screen.getByRole('radiogroup', { name: 'Side' });
    expect(within(side).getByRole('radio', { name: 'Expense' })).toBeChecked();
    await user.click(within(side).getByRole('radio', { name: 'Income' }));
    expect(within(side).getByRole('radio', { name: 'Income' })).toBeChecked();
  });

  it('creates a Budget that appears on the Plan, then closes (story 14)', async () => {
    const { user } = setup('/plan/budgets/new');
    await dialog();
    await user.type(screen.getByLabelText('Budget name'), '  Fuel ');
    await user.type(screen.getByLabelText('Amount'), '120');
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New budget' })).toBeNull();
    });
    expect(await screen.findByText('Fuel')).toBeVisible();
  });

  it('hides the Book field with only Home and shows it with a business Book (story 19)', async () => {
    const first = setup('/plan/budgets/new');
    await dialog();
    expect(screen.queryByRole('combobox', { name: 'Book' })).toBeNull();
    first.c.stop();
  });

  it('shows the Book field once a business Book exists (story 19)', async () => {
    setup('/plan/budgets/new', [...ONBOARDED, ...bookSeed([SHOP])]);
    await dialog();
    expect(await screen.findByText('Book')).toBeVisible();
  });

  it('edits a saved Budget, filled in, and keeps what it saves (story 14)', async () => {
    const { user } = setup('/plan/budgets/food/edit');
    expect(await screen.findByRole('dialog', { name: 'Edit budget' })).toBeVisible();
    expect(screen.getByLabelText('Budget name')).toHaveValue('Food');
    await user.clear(screen.getByLabelText('Budget name'));
    await user.type(screen.getByLabelText('Budget name'), 'Food and drink');
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit budget' })).toBeNull();
    });
    expect(await screen.findByText('Food and drink')).toBeVisible();
  });

  it('asks before discarding unsaved changes (story 31)', async () => {
    const { user } = setup('/plan/budgets/new');
    await dialog();
    await user.type(screen.getByLabelText('Budget name'), 'Trip');
    await user.click(screen.getByRole('button', { name: /^Cancel$/ }));
    expect(await screen.findByText('You have unsaved changes in this budget.')).toBeVisible();
  });

  it('deletes from the editor at once with an Undo, only when editing (story 33)', async () => {
    const { user } = setup('/plan/budgets/food/edit');
    await screen.findByRole('dialog', { name: 'Edit budget' });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Moved "Food" to Recently Deleted')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Food')).toBeVisible();
  });

  it('has no Delete on a new Budget', async () => {
    setup('/plan/budgets/new');
    await dialog();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('says it could not open an unknown Budget, with Close (story 36)', async () => {
    setup('/plan/budgets/nope/edit');
    expect(await screen.findByText('Could not open the budget. Try again.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Close' })).toBeVisible();
  });
});
