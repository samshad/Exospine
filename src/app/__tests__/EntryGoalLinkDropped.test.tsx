import { accountStatement, testAccount } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { AccountId, BudgetId, CurrencyCode, GoalId } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const SEED = [
  accountStatement(
    testAccount({ id: 'euro' as AccountId, name: 'Euro wallet', currency: 'EUR' as CurrencyCode }),
  ),
  goalStatement(testGoal({ id: 'g-trip' as GoalId, name: 'Holiday' })),
  budgetStatement(testBudget({ id: 'b-trip' as BudgetId, name: 'Japan trip', kind: 'manual' })),
];

async function open(path: string) {
  renderApp({ path, start: memoryStart([...ONBOARDED, ...SEED]) });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  return { user, dialog };
}

async function linkGoal(
  user: ReturnType<typeof userEvent.setup>,
  dialog: HTMLElement,
  chip = 'Taking out of: Holiday',
) {
  await user.click(await within(dialog).findByRole('combobox', { name: 'Goal' }));
  await user.click(await screen.findByRole('option', { name: 'Holiday' }));
  expect(within(dialog).getByText(chip)).toBeVisible();
}

async function chooseEuro(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
  await user.click(await screen.findByRole('option', { name: /Euro wallet/ }));
}

describe('A Goal link that stops fitting', () => {
  it('is removed with a notice when the Account changes currency (story 51)', async () => {
    const { user, dialog } = await open('/entries/new');
    await linkGoal(user, dialog);
    await chooseEuro(user, dialog);
    expect(await within(dialog).findByText(/no longer fit this account/)).toBeVisible();
    expect(within(dialog).queryByText('Taking out of: Holiday')).toBeNull();
    // No Goal is left in EUR, so the section hides.
    expect(within(dialog).queryByRole('combobox', { name: 'Goal' })).toBeNull();
  });

  it('shows one notice when the Budget link drops with it (story 51)', async () => {
    const { user, dialog } = await open('/entries/new?budget=b-trip');
    expect(await within(dialog).findByText('Budget: Japan trip')).toBeVisible();
    await linkGoal(user, dialog);
    await chooseEuro(user, dialog);
    await within(dialog).findByText(/no longer fit this account/);
    expect(within(dialog).getAllByText(/no longer fit this account/)).toHaveLength(1);
    expect(within(dialog).queryByText('Budget: Japan trip')).toBeNull();
    expect(within(dialog).queryByText('Taking out of: Holiday')).toBeNull();
  });

  it('shows the chip and one notice on a Transfer too (stories 50, 51)', async () => {
    const { user, dialog } = await open('/entries/new?mode=transfer');
    await linkGoal(user, dialog, 'Contributing to: Holiday');
    await user.click(within(dialog).getByRole('combobox', { name: 'From' }));
    await user.click(await screen.findByRole('option', { name: /Euro wallet/ }));
    await within(dialog).findByText(/no longer fit this account/);
    expect(within(dialog).getAllByText(/no longer fit this account/)).toHaveLength(1);
    expect(within(dialog).queryByText('Contributing to: Holiday')).toBeNull();
  });
});
