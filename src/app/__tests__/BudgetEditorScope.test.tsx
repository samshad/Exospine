import { accountStatement, testAccount } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { AccountId, BudgetId, CategoryId, CivilDate, CurrencyCode } from '@/domain';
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

const CHEQUING = testAccount({ id: 'acc-chq' as AccountId, name: 'Chequing' });
const WALLET = testAccount({
  id: 'acc-usd' as AccountId,
  name: 'Dollar wallet',
  currency: 'USD' as CurrencyCode,
});
const OLD = testAccount({ id: 'acc-old' as AccountId, name: 'Old card', isClosed: true });
const ACCOUNTS = [CHEQUING, WALLET, OLD].map(accountStatement);

const FOOD = budgetStatement(
  testBudget({ id: 'food' as BudgetId, name: 'Food', startDate: '2026-12-01' as CivilDate }),
);

function setup(path: string, extra = [FOOD]) {
  const c = controlledStart([...ONBOARDED, ...ACCOUNTS, ...extra]);
  renderApp({ path, start: c.start });
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

const NOTHING = 'Nothing picked yet: every category counts.';
const scope = () => screen.getByRole('radiogroup', { name: 'Categories' });
const box = (name: string) => screen.getByRole('checkbox', { name });
/** The Categories come once their use and spending are read (#984). */
const listed = (name: string) => screen.findByRole('checkbox', { name });

describe('Budget editor categories (stories 24, 25)', () => {
  it('starts on All with no list, and Only selected shows the note and this Side only (story 24)', async () => {
    const user = setup('/plan/budgets/new');
    await screen.findByRole('dialog', { name: 'New budget' });
    expect(within(scope()).getByRole('radio', { name: 'All' })).toBeChecked();
    expect(screen.queryByText(NOTHING)).toBeNull();
    await user.click(within(scope()).getByRole('radio', { name: 'Only selected' }));
    expect(screen.getByText(NOTHING)).toBeVisible();
    expect(await listed('Groceries')).not.toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'Salary' })).toBeNull();
    await user.click(box('Groceries'));
    expect(screen.queryByText(NOTHING)).toBeNull();
    await user.click(within(scope()).getByRole('radio', { name: 'All except' }));
    expect(await listed('Groceries')).toBeChecked();
  });

  it('lists the Income categories on an Income budget (story 24)', async () => {
    const user = setup('/plan/budgets/new');
    await screen.findByRole('dialog', { name: 'New budget' });
    await user.click(screen.getByRole('radio', { name: 'Income' }));
    await user.click(within(scope()).getByRole('radio', { name: 'All except' }));
    expect(await listed('Salary')).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: 'Groceries' })).toBeNull();
  });

  it('saves the picked categories, shown on Manage as a count (story 24)', async () => {
    const user = setup('/plan/budgets');
    await user.click(await screen.findByRole('link', { name: 'New budget' }));
    await screen.findByRole('dialog', { name: 'New budget' });
    await user.type(screen.getByLabelText('Budget name'), 'Fuel');
    await user.type(screen.getByLabelText('Amount'), '90');
    await user.click(within(scope()).getByRole('radio', { name: 'Only selected' }));
    await user.click(await listed('Transport'));
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    // The Manage page draws again as the editor closes, so look the row up afresh each try.
    await waitFor(() => {
      expect(screen.getByText('1 category')).toBeVisible();
    });
  });

  it('opens a saved Budget on its stored scope (story 24)', async () => {
    const included = ['cat-groceries' as CategoryId];
    const saved = budgetStatement(
      testBudget({ id: 'only' as BudgetId, name: 'Only', includedCategoryIds: included }),
    );
    setup('/plan/budgets/only/edit', [saved]);
    await screen.findByRole('dialog', { name: 'Edit budget' });
    expect(within(scope()).getByRole('radio', { name: 'Only selected' })).toBeChecked();
    expect(await listed('Groceries')).toBeChecked();
  });

  it('offers the currencies of the accounts as pills and warns only on a saved Budget (story 25)', async () => {
    const user = setup('/plan/budgets/food/edit');
    await screen.findByRole('dialog', { name: 'Edit budget' });
    const pills = screen.getByRole('radiogroup', { name: 'Currency' });
    expect(within(pills).getByRole('radio', { name: 'CAD' })).toBeChecked();
    expect(screen.queryByText(/keep their amounts/)).toBeNull();
    await user.click(within(pills).getByRole('radio', { name: 'USD' }));
    expect(
      screen.getByText('Category Limits keep their amounts in the new currency.'),
    ).toBeVisible();
  });

  it('gives no currency warning on a new Budget (story 25)', async () => {
    const user = setup('/plan/budgets/new');
    await screen.findByRole('dialog', { name: 'New budget' });
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Currency' })).getByRole('radio', {
        name: 'USD',
      }),
    );
    expect(screen.queryByText(/keep their amounts/)).toBeNull();
  });
});

describe('Budget editor accounts (story 26)', () => {
  it('shows "All CAD accounts" and only the open CAD accounts', async () => {
    setup('/plan/budgets/new');
    await screen.findByRole('dialog', { name: 'New budget' });
    expect(screen.getByText('All CAD accounts')).toBeVisible();
    expect(box('Chequing')).not.toBeChecked();
    expect(box('Cash')).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: 'Dollar wallet' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Old card' })).toBeNull();
  });

  it('shows a closed account only while it is chosen', async () => {
    const withOld = budgetStatement(
      testBudget({ id: 'old' as BudgetId, name: 'Old', accountIds: ['acc-old' as AccountId] }),
    );
    setup('/plan/budgets/old/edit', [withOld]);
    await screen.findByRole('dialog', { name: 'Edit budget' });
    expect(box('Old card')).toBeChecked();
    expect(screen.queryByText('All CAD accounts')).toBeNull();
  });

  it('drops chosen accounts in other currencies when the currency changes', async () => {
    const user = setup('/plan/budgets/new');
    await screen.findByRole('dialog', { name: 'New budget' });
    await user.click(box('Chequing'));
    expect(box('Chequing')).toBeChecked();
    expect(screen.queryByText('All CAD accounts')).toBeNull();
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Currency' })).getByRole('radio', {
        name: 'USD',
      }),
    );
    expect(screen.getByText('All USD accounts')).toBeVisible();
    expect(box('Dollar wallet')).not.toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'Chequing' })).toBeNull();
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Currency' })).getByRole('radio', {
        name: 'CAD',
      }),
    );
    await waitFor(() => {
      expect(box('Chequing')).not.toBeChecked();
    });
  });
});
