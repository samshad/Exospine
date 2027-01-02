import { categorySeed, entrySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dec } from './helpers/ledger-seed';
import { block, endSummaryDay, openSummary, row, startSummaryDay } from './helpers/summary-screen';
import { SUMMARY_SEED } from './helpers/summary-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SEED = [
  ...SUMMARY_SEED,
  ...categorySeed([
    testCategory({ id: 'cat-old' as CategoryId, name: 'Old Habit', isArchived: true }),
    testCategory({ id: 'cat-gone' as CategoryId, name: 'Ancient', isArchived: true }),
    testCategory({
      id: 'cat-cafe' as CategoryId,
      name: 'Cafes',
      parentId: 'cat-groceries' as CategoryId,
    }),
  ]),
  ...entrySeed([dec('Habit', '2026-12-06', { categoryId: 'cat-old' as CategoryId })]),
];

beforeEach(() => {
  startSummaryDay();
});
afterEach(endSummaryDay);

const group = (name: string) => screen.findByRole('group', { name });
const chip = async (name: string, label: RegExp) =>
  within(await group(name)).findByRole('button', { name: label });

describe('Summary chips', () => {
  it('lists open Accounts, then closed ones used in the period with a Closed tag', async () => {
    openSummary('/reports/summary', SEED);
    const accounts = within(await group('Accounts'));
    const names = accounts.getAllByRole('button').map((button) => button.textContent);
    expect(names).toEqual(['All accounts', 'Cash', 'Dollars', 'SavingsClosed']);
    expect(accounts.getByRole('button', { name: 'All accounts' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('leaves out a closed Account with no Entries in the period', async () => {
    openSummary('/reports/summary?period=2026-11', SEED);
    const accounts = within(await group('Accounts'));
    expect(accounts.getByRole('button', { name: 'Cash' })).toBeInTheDocument();
    expect(accounts.queryByRole('button', { name: /^Savings/ })).toBeNull();
  });

  it('keeps a chosen closed Account and archived Category pressed in a period they miss', async () => {
    openSummary('/reports/summary?period=2026-11&accounts=acc-sav&categories=cat-gone', SEED);
    expect(await chip('Accounts', /^Savings/)).toHaveAttribute('aria-pressed', 'true');
    expect(await chip('Accounts', /^All accounts/)).toHaveAttribute('aria-pressed', 'false');
    expect(await chip('Categories', /^Ancient/)).toHaveAttribute('aria-pressed', 'true');
  });

  it('lists main Categories only, and an archived one only when it has Entries', async () => {
    const { user } = openSummary('/reports/summary', SEED);
    const categories = within(await group('Categories'));
    expect(await categories.findByRole('button', { name: 'Groceries' })).toBeInTheDocument();
    expect(categories.getByRole('button', { name: 'Old Habit' })).toBeInTheDocument();
    // The closed row leaves out every unused Category, so open it before looking for what is absent.
    await user.click(categories.getByRole('button', { name: 'Show all 13 categories' }));
    expect(await categories.findByRole('button', { name: 'Housing' })).toBeInTheDocument();
    expect(categories.queryByRole('button', { name: 'Ancient' })).toBeNull();
    expect(categories.queryByRole('button', { name: 'Cafes' })).toBeNull();
  });

  it('narrows to a chosen Account, writes it by replacing, and All clears it', async () => {
    const { user, router } = openSummary('/reports/summary', SEED);
    await user.click(await chip('Accounts', /^Dollars/));
    await waitFor(() => {
      expect(router.state.location.search).toBe('?accounts=acc-usd');
    });
    expect(router.state.historyAction).toBe('REPLACE');
    expect(await row('USD', 'Expense')).toBe('Expense$7.00 USD');
    expect(screen.queryByRole('region', { name: 'CAD' })).toBeNull();
    expect(await chip('Accounts', /^Dollars/)).toHaveAttribute('aria-pressed', 'true');
    await user.click(await chip('Accounts', /^All accounts/));
    await waitFor(() => {
      expect(router.state.location.search).toBe('');
    });
    expect(await block('CAD')).toBeInTheDocument();
  });

  it('narrows by Category and keeps the Account chips', async () => {
    const { user } = openSummary('/reports/summary?accounts=default', SEED);
    expect(await row('CAD', 'Expense')).toBe('Expense$24.00 CAD');
    await user.click(await chip('Categories', /^Old Habit/));
    expect(await row('CAD', 'Expense')).toBe('Expense$12.00 CAD');
    expect(await row('CAD', 'Income')).toBe('Income$0.00 CAD');
  });

  it('opens narrowed from the address and hides Lent and Borrowed while a chip is on', async () => {
    openSummary('/reports/summary?accounts=default', SEED);
    expect(await row('CAD', 'Income')).toBe('Income$500.00 CAD');
    const cad = await block('CAD');
    expect(within(cad).queryByText('Lent', { selector: 'dt' })).toBeNull();
    expect(within(cad).queryByText('Borrowed', { selector: 'dt' })).toBeNull();
    expect(await chip('Accounts', /^Cash/)).toHaveAttribute('aria-pressed', 'true');
  });
});
