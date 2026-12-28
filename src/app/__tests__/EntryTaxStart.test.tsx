import { entrySeed, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { BudgetId, Entry, GoalId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED } from './helpers/render-app';
import { BUSINESS_SEED, HST, openTax, taxSeed } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const chip = (dialog: HTMLElement, name: string) => within(dialog).getByRole('button', { name });
const isPressed = (dialog: HTMLElement, name: string) => {
  expect(chip(dialog, name)).toHaveAttribute('aria-pressed', 'true');
};
const taxed = (over: Partial<Entry> = {}): Entry =>
  testEntry({
    id: 'e1' as never,
    amount: 1140 as never,
    taxRateId: 'hst',
    taxLabel: 'HST',
    taxRate: 14000 as never,
    taxAmount: 140 as never,
    ...over,
  });

describe('Tax start on a new Entry', () => {
  it('starts on the default rate in a Business Book and saves it', async () => {
    const { dialog, user, amount, rows } = await openTax('/entries/new?account=biz', taxSeed(HST));
    isPressed(dialog, 'HST 14%');
    await user.type(amount, '11.40');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await rows()).toEqual([
        expect.objectContaining({ tax_rate_id: 'hst', tax_amount: 140, tax_is_manual: 0 }),
      ]);
    });
  });

  it('starts on "No tax" in Home, with Tax off, and with no default rate', async () => {
    const home = await openTax('/entries/new', taxSeed(HST));
    isPressed(home.dialog, 'No tax');
    home.unmount();
    const off = await openTax('/entries/new', [...ONBOARDED, ...BUSINESS_SEED, HST]);
    expect(within(off.dialog).queryByText('Tax')).not.toBeInTheDocument();
    off.unmount();
    const none = await openTax('/entries/new', taxSeed());
    isPressed(none.dialog, 'No tax');
  });

  it('moves the start when the Book is changed by hand, and keeps a pick after that', async () => {
    const { dialog, user } = await openTax('/entries/new', taxSeed(HST));
    isPressed(dialog, 'No tax');
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(await screen.findByRole('option', { name: 'Shop' }));
    isPressed(dialog, 'HST 14%');
    await user.click(chip(dialog, 'Custom %'));
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(await screen.findByRole('option', { name: 'Home' }));
    isPressed(dialog, 'Custom %');
  });

  it('pins the start pick when its pressed chip is tapped (ADR 0040)', async () => {
    const { dialog, user } = await openTax('/entries/new?account=biz', taxSeed(HST));
    isPressed(dialog, 'HST 14%');
    await user.click(chip(dialog, 'HST 14%'));
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(await screen.findByRole('option', { name: 'Home' }));
    isPressed(dialog, 'HST 14%');
  });

  it('moves the start when an Account with a Business default Book is picked', async () => {
    const { dialog, user } = await openTax('/entries/new', taxSeed(HST));
    isPressed(dialog, 'No tax');
    await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
    await user.click(await screen.findByRole('option', { name: /Business Chequing/ }));
    isPressed(dialog, 'HST 14%');
  });

  it('starts on the default rate for a Calendar day, Budget add and Add Scheduled in Business', async () => {
    const day = await openTax('/entries/new?account=biz&date=2026-12-10', taxSeed(HST));
    isPressed(day.dialog, 'HST 14%');
    day.unmount();
    const trip = testBudget({ id: 'b-trip' as BudgetId, name: 'Japan trip', kind: 'manual' });
    const budget = await openTax(
      '/entries/new?account=biz&budget=b-trip',
      taxSeed(HST, budgetStatement(trip)),
    );
    expect(within(budget.dialog).getByText('Budget: Japan trip')).toBeVisible();
    isPressed(budget.dialog, 'HST 14%');
    budget.unmount();
    const scheduled = await openTax('/entries/new?account=biz&schedule=upcoming', taxSeed(HST));
    expect(within(scheduled.dialog).getByRole('radio', { name: 'Upcoming' })).toBeChecked();
    isPressed(scheduled.dialog, 'HST 14%');
  });

  it('starts a Transfer converted to Expense on the default rate, with no earlier pick', async () => {
    const { dialog, user } = await openTax('/entries/new?account=biz', taxSeed(HST));
    await user.click(chip(dialog, 'No tax'));
    await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
    await user.click(await screen.findByRole('tab', { name: 'Expense' }));
    await waitFor(() => {
      isPressed(screen.getByRole('dialog', { name: 'New entry' }), 'HST 14%');
    });
  });

  it('starts a Goal-prefilled New Entry in Business on "No tax"', async () => {
    const { dialog } = await openTax(
      '/entries/new?goal=g-trip&account=biz&category=cat-pay',
      taxSeed(HST, goalStatement(testGoal({ id: 'g-trip' as GoalId, name: 'Holiday' }))),
    );
    expect(await within(dialog).findByRole('combobox', { name: 'Goal' })).toHaveTextContent(
      'Holiday',
    );
    isPressed(dialog, 'No tax');
  });

  it('starts plain again after Save & add another', async () => {
    const { dialog, user, amount } = await openTax('/entries/new?account=biz', taxSeed(HST));
    await user.type(amount, '11.40');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(chip(dialog, 'No tax'));
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    const again = await screen.findByRole('dialog', { name: 'New entry' });
    await waitFor(() => {
      expect(within(again).getByRole('button', { name: 'HST 14%' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });
  });
});

describe('Tax start on Edit and Duplicate', () => {
  it('keeps the saved tax on Edit, even in Home', async () => {
    const { dialog } = await openTax(
      '/entries/e1',
      taxSeed(HST, ...entrySeed([taxed()])),
      'Edit entry',
    );
    isPressed(dialog, 'HST 14%');
    expect(within(dialog).getByText('HST Amount $1.40 CAD')).toBeVisible();
  });

  it('carries the saved tax into a Duplicate', async () => {
    const { dialog, user } = await openTax(
      '/entries/e1',
      taxSeed(HST, ...entrySeed([taxed()])),
      'Edit entry',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
    isPressed(await screen.findByRole('dialog', { name: 'New entry' }), 'HST 14%');
  });
});

describe('Tax on a loan row', () => {
  it('shows no Tax section on a loan payment', async () => {
    const loan = testEntry({
      id: 'lp1' as never,
      kind: 'loan-payment',
      taxRateId: 'hst',
      taxLabel: 'HST',
      taxRate: 14000 as never,
      taxAmount: 140 as never,
    });
    const { dialog } = await openTax(
      '/entries/lp1',
      taxSeed(HST, ...entrySeed([loan])),
      'Edit entry',
    );
    expect(within(dialog).queryByText('Tax')).not.toBeInTheDocument();
  });
});
