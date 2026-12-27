import { type Statement, type StartupResult } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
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

const bid = (id: string) => id as BudgetId;
const TRIP = testBudget({ id: bid('b-trip'), name: 'Japan trip', kind: 'manual' });
const SALARY = testBudget({
  id: bid('b-pay'),
  name: 'Side income',
  kind: 'manual',
  side: 'income',
});
const GROCERIES = testBudget({ id: bid('b-auto'), name: 'Groceries cap', sortOrder: 1 });
const OTHERS = [
  testBudget({ id: bid('b-old'), name: 'Old trip', kind: 'manual', isArchived: true }),
  testBudget({
    id: bid('b-usd'),
    name: 'US trip',
    kind: 'manual',
    currency: 'USD' as CurrencyCode,
  }),
  testBudget({ id: bid('b-biz'), name: 'Biz trip', kind: 'manual', bookId: 'business' as never }),
];
const ALL = [TRIP, SALARY, GROCERIES, ...OTHERS].map(budgetStatement);

async function open(path: string, seed: readonly Statement[] = ALL) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([...ONBOARDED, ...seed]);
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
    opened[0]?.client.query<{ manual_budget_id: string | null; excluded_budget_ids: string }>(
      'SELECT manual_budget_id, excluded_budget_ids FROM entries',
    ) ?? Promise.resolve([]);
  return { user, dialog, links };
}

async function fill(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
  await user.type(within(dialog).getByLabelText('Amount'), '10');
  await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
}

describe('Budget links in the Entry editor', () => {
  it('shows no Budget section when no Budget fits (story 62)', async () => {
    const { dialog } = await open('/entries/new', []);
    expect(within(dialog).queryByRole('combobox', { name: 'Budget' })).toBeNull();
    expect(within(dialog).queryByText('Exclude from Budget')).toBeNull();
  });

  it('lists only non-archived Manual Budgets of the currency, Side and Book (story 62)', async () => {
    const { user, dialog } = await open('/entries/new');
    await fill(user, dialog);
    const picker = await within(dialog).findByRole('combobox', { name: 'Budget' });
    expect(picker).toHaveTextContent('Manual Budget');
    await user.click(picker);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Manual Budget',
      'Japan trip',
    ]);
  });

  it('links a Manual Budget, names it in a chip and saves it (story 63)', async () => {
    const { user, dialog, links } = await open('/entries/new');
    await fill(user, dialog);
    expect(within(dialog).queryByText('Budget: Japan trip')).toBeNull();
    await user.click(await within(dialog).findByRole('combobox', { name: 'Budget' }));
    await user.click(await screen.findByRole('option', { name: 'Japan trip' }));
    expect(within(dialog).getByText('Budget: Japan trip')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await links()).toEqual([{ manual_budget_id: 'b-trip', excluded_budget_ids: '[]' }]);
    });
  });

  it('lists the Automatic Budgets the Entry would count in and saves an exclusion (story 64)', async () => {
    const { user, dialog, links } = await open('/entries/new');
    await fill(user, dialog);
    await user.click(await within(dialog).findByRole('checkbox', { name: 'Groceries cap' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await links()).toEqual([
        { manual_budget_id: null, excluded_budget_ids: '["b-auto"]' },
      ]);
    });
  });

  it('un-excludes a Budget the stored Entry excluded (story 64)', async () => {
    const stored = testEntry({ excludedBudgetIds: ['b-auto'] });
    const { user, dialog, links } = await open(`/entries/${stored.id}`, [
      ...ALL,
      ...entrySeed([stored]),
    ]);
    const box = await within(dialog).findByRole('checkbox', { name: 'Groceries cap' });
    expect(box).toBeChecked();
    await user.click(box);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await links()).toEqual([{ manual_budget_id: null, excluded_budget_ids: '[]' }]);
    });
  });

  it('opens from a Budget page with the link and the Side preselected (story 55)', async () => {
    const { user, dialog } = await open('/entries/new?budget=b-pay&side=income');
    expect(within(dialog).getByRole('tab', { name: 'Income' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(await within(dialog).findByText('Budget: Side income')).toBeVisible();
    // Opened from the address, the link is not an unsaved edit: Cancel closes at once.
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New entry' })).toBeNull();
    });
  });

  it('has no Budget section on a Transfer (story 66)', async () => {
    const seed = [
      ...ALL,
      accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
    ];
    const { dialog } = await open('/entries/new?mode=transfer&from=chq', seed);
    expect(within(dialog).queryByRole('combobox', { name: 'Budget' })).toBeNull();
    expect(within(dialog).queryByText('Exclude from Budget')).toBeNull();
  });

  it('clears both links when an Entry is converted to a Transfer (story 66)', async () => {
    const stored = testEntry({ manualBudgetId: 'b-trip', excludedBudgetIds: ['b-auto'] });
    const seed = [
      ...ALL,
      accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
      ...entrySeed([stored]),
    ];
    const { user, dialog, links } = await open(`/entries/${stored.id}`, seed);
    await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
    const converting = await screen.findByRole('dialog', { name: 'Edit entry' });
    await user.click(await within(converting).findByRole('combobox', { name: 'To' }));
    await user.click(await screen.findByRole('option', { name: /Chequing/ }));
    await user.click(within(converting).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await links()).toEqual([
        { manual_budget_id: null, excluded_budget_ids: '[]' },
        { manual_budget_id: null, excluded_budget_ids: '[]' },
      ]);
    });
  });
});
