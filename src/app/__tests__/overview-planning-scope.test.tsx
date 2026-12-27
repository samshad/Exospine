import { bookSeed, entrySeed, loanRow, loanStatement, testBook, testLoan } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { BookId, BookScope, BudgetId, CivilDate, GoalId, LoanId, MinorUnits } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { series, waiting } from './helpers/overview-seed';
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
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

const day = (value: string) => value as CivilDate;
const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', kind: 'business', sortOrder: 1 });
const HOME: BookScope = { kind: 'one', bookId: 'home' as BookId };
/** What the switcher's one Business segment sets while a single Business Book exists. */
const BUSINESS: BookScope = { kind: 'all-except', bookId: 'home' as BookId };
const ALL: BookScope = { kind: 'all' };

const budget = (name: string, over = {}) =>
  budgetStatement(
    testBudget({ id: name as BudgetId, name, startDate: day('2026-12-01'), ...over }),
  );
const loan = (name: string, over = {}) =>
  loanStatement(testLoan({ id: name as LoanId, name, ...over }));

const SEED = [
  ...ONBOARDED,
  ...bookSeed([SHOP]),
  ...entrySeed([
    waiting('Rent'),
    waiting('Paint', { bookId: SHOP.id }),
    series('Hosting'),
    series('Tools', { bookId: SHOP.id, currency: 'USD', amount: 1000 as MinorUnits }),
    loanRow('p-Sam', 'Sam' as LoanId, 'loan-principal', 100000),
    loanRow('p-Van', 'Van' as LoanId, 'loan-principal', 100000),
  ]),
  budget('Food'),
  budget('Stock', { bookId: SHOP.id, currency: 'USD' }),
  goalStatement(
    testGoal({ id: 'Holiday' as GoalId, name: 'Holiday', targetAmount: 60000 as MinorUnits }),
  ),
  loan('Sam', { sortOrder: 1 }),
  loan('Van', { bookId: SHOP.id }),
];

const region = (name: string) => screen.findByRole('region', { name });
const linkNames = (box: HTMLElement) =>
  within(box)
    .queryAllByRole('link')
    .map((link) => link.textContent);
const mentions = (names: string[], word: string) => names.some((name) => name.includes(word));

async function showScope(scope: BookScope, strip: string[], budgets: string[], loans: string[]) {
  act(() => {
    useBookScopeStore.setState({ scope });
  });
  await waitFor(() => {
    const rows = within(screen.getByRole('region', { name: 'Due now' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    for (const name of ['Rent', 'Paint']) {
      expect(mentions(rows, name)).toBe(strip.includes(name));
    }
    const shown = linkNames(screen.getByRole('region', { name: 'Budgets' }));
    for (const name of ['Food', 'Stock']) {
      expect(mentions(shown, name)).toBe(budgets.includes(name));
    }
    const goalsLoans = linkNames(screen.getByRole('region', { name: 'Goals & Loans' }));
    for (const name of ['Sam', 'Van']) {
      expect(mentions(goalsLoans, name)).toBe(loans.includes(name));
    }
  });
  // Goals are not Book-bound: they show in every scope.
  expect(mentions(linkNames(await region('Goals & Loans')), 'Holiday')).toBe(true);
}

describe('Overview planning cards follow the Book scope', () => {
  it('changes the strip, Budgets and Loans for Home, Business and All Books; Goals show in all (stories 59, 60)', async () => {
    renderApp({ path: '/overview', seed: SEED });
    await showScope(ALL, ['Rent', 'Paint'], ['Food', 'Stock'], ['Sam', 'Van']);
    await showScope(HOME, ['Rent'], ['Food'], ['Sam']);
    await showScope(BUSINESS, ['Paint'], ['Stock'], ['Van']);
    await showScope(ALL, ['Rent', 'Paint'], ['Food', 'Stock'], ['Sam', 'Van']);
  });

  it('changes Repeating costs with the scope and shows two currencies apart, never summed (stories 59, 60)', async () => {
    renderApp({ path: '/overview', seed: SEED });
    const lines = async () =>
      within(await region('Repeating costs'))
        .getAllByRole('listitem')
        .map((item) => item.textContent);
    await waitFor(async () => {
      expect(await lines()).toHaveLength(2);
    });
    const both = await lines();
    expect(both[0]).toContain('$412.00 CAD a month');
    expect(both[1]).toContain('$10.00 USD a month');
    expect(both.join(' ')).not.toContain('$422.00');

    act(() => {
      useBookScopeStore.setState({ scope: HOME });
    });
    await waitFor(async () => {
      expect(await lines()).toHaveLength(1);
    });
    expect((await lines())[0]).toContain('CAD');

    act(() => {
      useBookScopeStore.setState({ scope: BUSINESS });
    });
    await waitFor(async () => {
      expect(await lines()).toHaveLength(1);
    });
    expect((await lines())[0]).toContain('$10.00 USD a month');
  });
});
