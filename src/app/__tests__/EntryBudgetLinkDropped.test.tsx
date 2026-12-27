import { type StartupResult } from '@/db';
import { accountStatement, testAccount, testEntry, entrySeed } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { AccountId, BudgetId, CurrencyCode } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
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

const TRIP = testBudget({ id: 'b-trip' as BudgetId, name: 'Japan trip', kind: 'manual' });
const SEED = [
  accountStatement(
    testAccount({ id: 'euro' as AccountId, name: 'Euro wallet', currency: 'EUR' as CurrencyCode }),
  ),
  budgetStatement(TRIP),
];

async function open(path: string, extra: ReturnType<typeof entrySeed> = []) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([...ONBOARDED, ...SEED, ...extra]);
  renderApp({
    path,
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: /^(New|Edit) entry$/ });
  await within(dialog).findByLabelText('Amount');
  const links = () =>
    opened[0]?.client.query<{ manual_budget_id: string | null }>(
      'SELECT manual_budget_id FROM entries',
    ) ?? Promise.resolve([]);
  return { user, dialog, links };
}

async function chooseAccount(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
  await user.click(await screen.findByRole('option', { name: /Euro wallet/ }));
}

describe('A Budget link that stops fitting', () => {
  it('is removed with a notice when the Account changes currency (story 65)', async () => {
    const { user, dialog } = await open('/entries/new?budget=b-trip');
    expect(await within(dialog).findByText('Budget: Japan trip')).toBeVisible();
    await chooseAccount(user, dialog);
    expect(await within(dialog).findByText(/no longer fit this account/)).toBeVisible();
    expect(within(dialog).queryByText('Budget: Japan trip')).toBeNull();
  });

  it('drops a stale link silently on Save and never blocks it (story 68)', async () => {
    const stored = testEntry({ manualBudgetId: 'b-gone' });
    const { user, dialog, links } = await open(`/entries/${stored.id}`, entrySeed([stored]));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await links()).toEqual([{ manual_budget_id: null }]);
    });
  });
});
