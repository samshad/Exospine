import { type Statement, type StartupResult } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import { loanStatement, testLoan } from '@/db/testing/loan-fixture';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { type BudgetId, type GoalId, HOME_BOOK_ID, type LoanId } from '@/domain';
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

const lid = (id: string) => id as LoanId;
// A No-account Loan counted under Transport (ADR 0036): its payments carry Transport.
const CAR = testLoan({
  id: lid('l-car'),
  name: 'Car loan',
  direction: 'borrowed',
  countedCategoryId: 'cat-transport' as never,
});
const LENT = testLoan({ id: lid('l-lent'), name: 'Loan to Sam', direction: 'lent', sortOrder: 1 });
const OLD = testLoan({
  id: lid('l-old'),
  name: 'Old loan',
  direction: 'borrowed',
  isArchived: true,
  sortOrder: 2,
});
const ALL = [CAR, LENT, OLD].map(loanStatement);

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
  const rows = () =>
    opened[0]?.client.query<{ kind: string; loan_id: string | null; category_id: string | null }>(
      'SELECT kind, loan_id, category_id FROM entries',
    ) ?? Promise.resolve([]);
  return { user, dialog, rows };
}

describe('Loan section in the Entry editor', () => {
  it('lists the Loans that fit the payment side, "No loan" first, and leaves out archived ones', async () => {
    const { user, dialog } = await open('/entries/new');
    const picker = await within(dialog).findByRole('combobox', { name: 'Loan' });
    expect(picker).toHaveTextContent('No loan');
    await user.click(picker);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'No loan',
      'Car loan',
    ]);
  });

  it('shows no Loan section when no Loan fits', async () => {
    const { dialog } = await open('/entries/new', [loanStatement(LENT)]);
    expect(within(dialog).queryByRole('combobox', { name: 'Loan' })).toBeNull();
  });

  it('links a Loan, names it in a chip and saves a Loan payment under its counted Category', async () => {
    const { user, dialog, rows } = await open('/entries/new');
    await user.type(within(dialog).getByLabelText('Amount'), '10');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(await within(dialog).findByRole('combobox', { name: 'Loan' }));
    await user.click(await screen.findByRole('option', { name: 'Car loan' }));
    expect(within(dialog).getByText('Payment for: Car loan')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await rows()).toEqual([
        { kind: 'loan-payment', loan_id: 'l-car', category_id: 'cat-transport' },
      ]);
    });
  });

  it('shows a saved loan row read-only with a "Loan: <name>" chip', async () => {
    const stored = testEntry({
      kind: 'loan-payment',
      loanId: 'l-car',
      categoryId: null,
      amount: 1000 as never,
    });
    const { dialog } = await open(`/entries/${stored.id}`, [...ALL, ...entrySeed([stored])]);
    const picker = await within(dialog).findByRole('combobox', { name: 'Loan' });
    expect(picker).toHaveTextContent('Car loan');
    expect(picker).toBeDisabled();
    expect(within(dialog).getByText('Loan: Car loan')).toBeVisible();
  });

  it('clears the Goal and Budget links on a loan row and keeps the Entry Book (story 96, Q14)', async () => {
    const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
    const base = memoryStart([
      ...ONBOARDED,
      loanStatement({ ...CAR, bookId: 'business' as never }),
      goalStatement(testGoal({ id: 'g-trip' as GoalId, name: 'Holiday' })),
      budgetStatement(testBudget({ id: 'b-trip' as BudgetId, name: 'Japan trip', kind: 'manual' })),
    ]);
    renderApp({
      path: '/entries/new',
      start: async () => {
        const result = await base();
        if (result.kind === 'ready') opened.push(result.database);
        return result;
      },
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    await user.type(await within(dialog).findByLabelText('Amount'), '10');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    const choose = async (picker: string, option: string) => {
      await user.click(await within(dialog).findByRole('combobox', { name: picker }));
      await user.click(await screen.findByRole('option', { name: option }));
    };
    await choose('Goal', 'Holiday');
    await choose('Budget', 'Japan trip');
    await choose('Loan', 'Car loan');
    expect(within(dialog).queryByRole('combobox', { name: 'Goal' })).toBeNull();
    expect(within(dialog).queryByRole('combobox', { name: 'Budget' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(
        await opened[0]?.client.query(
          'SELECT kind, goal_id, manual_budget_id, excluded_budget_ids, book_id FROM entries',
        ),
      ).toEqual([
        {
          kind: 'loan-payment',
          goal_id: null,
          manual_budget_id: null,
          excluded_budget_ids: '[]',
          book_id: HOME_BOOK_ID,
        },
      ]);
    });
  });
});
