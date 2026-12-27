import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { AccountId, BudgetId, CurrencyCode, Entry } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED } from './helpers/render-app';
import { GST, HST, openTax, rateRow, taxSeed } from './helpers/tax-entry-seed';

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
const chip = (dialog: HTMLElement, name: string) => within(dialog).getByRole('button', { name });
const pressed = (dialog: HTMLElement, name: string) => {
  expect(chip(dialog, name)).toHaveAttribute('aria-pressed', 'true');
};

describe('Tax section on the Entry form', () => {
  it('sits between the Book row and the Links rows on Income and Expense', async () => {
    const trip = testBudget({ id: 'b-trip' as BudgetId, name: 'Japan trip', kind: 'manual' });
    const { dialog, user } = await openTax(
      '/entries/new?budget=b-trip',
      taxSeed(HST, budgetStatement(trip)),
    );
    const book = within(dialog).getByRole('combobox', { name: 'Book' });
    const label = within(dialog).getByText('Tax');
    const links = within(dialog).getByRole('combobox', { name: 'Budget' });
    expect(book.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(label.compareDocumentPosition(links) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(within(dialog).getByRole('tab', { name: 'Income' }));
    expect(within(dialog).getByText('Tax')).toBeVisible();
  });

  it('is absent on a Transfer, with Tax off, and on a Balance Correction', async () => {
    const first = await openTax('/entries/new', taxSeed(HST));
    await first.user.click(within(first.dialog).getByRole('tab', { name: 'Transfer' }));
    expect(within(first.dialog).queryByText('Tax')).not.toBeInTheDocument();
    first.unmount();
    const off = await openTax('/entries/new', [...ONBOARDED, HST]);
    expect(within(off.dialog).queryByText('Tax')).not.toBeInTheDocument();
    off.unmount();
    const correction = testEntry({
      id: 'c1' as never,
      kind: 'balance-correction',
      categoryId: null,
    });
    const edit = await openTax('/entries/c1', taxSeed(...entrySeed([correction])), 'Edit entry');
    expect(within(edit.dialog).queryByText('Tax')).not.toBeInTheDocument();
  });

  it('offers only "No tax" and "Custom %" with the Settings line when no rate is saved', async () => {
    const { dialog } = await openTax('/entries/new', taxSeed());
    const group = within(dialog).getByRole('group', { name: 'Tax' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['No tax', 'Custom %']);
    expect(within(dialog).getByText('Save a rate you use often in Settings > Tax.')).toBeVisible();
  });

  it('lists live rates default first, and previews the tax inside 11.40', async () => {
    const { dialog, user, amount } = await openTax('/entries/new', taxSeed(GST, HST));
    const group = within(dialog).getByRole('group', { name: 'Tax' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['HST 14%', 'GST 5%', 'No tax', 'Custom %']);
    await user.type(amount, '11.40');
    await user.click(chip(dialog, 'HST 14%'));
    expect(within(dialog).getByText('HST Amount $1.40 CAD')).toBeVisible();
    expect(within(dialog).getByText('Pre-HST $10.00 CAD · paid $1.40 CAD')).toBeVisible();
    expect(within(dialog).getByText('14% Included')).toBeVisible();
    expect(within(dialog).queryByText('Save a rate', { exact: false })).not.toBeInTheDocument();
  });

  it('says "collected" on Income and keeps the form word on a Refund', async () => {
    const { dialog, user, amount } = await openTax('/entries/new', taxSeed(HST));
    await user.type(amount, '11.40');
    await user.click(chip(dialog, 'HST 14%'));
    await user.click(within(dialog).getByRole('tab', { name: 'Income' }));
    expect(within(dialog).getByText('Pre-HST $10.00 CAD · collected $1.40 CAD')).toBeVisible();
    await user.click(within(dialog).getByRole('tab', { name: 'Expense' }));
    await user.click(within(dialog).getByRole('switch', { name: 'This is a refund' }));
    expect(within(dialog).getByText('Pre-HST $10.00 CAD · paid $1.40 CAD')).toBeVisible();
  });

  it('asks for an amount while it is empty or 0, and says "No tax applied" on No tax', async () => {
    const { dialog, user, amount } = await openTax('/entries/new', taxSeed(HST));
    await user.click(chip(dialog, 'HST 14%'));
    expect(within(dialog).getByText('Enter amount to preview the tax')).toBeVisible();
    await user.type(amount, '0');
    expect(within(dialog).getByText('Enter amount to preview the tax')).toBeVisible();
    await user.click(chip(dialog, 'No tax'));
    expect(within(dialog).getByText('No tax applied')).toBeVisible();
    expect(within(dialog).queryByText(/Amount \$/)).not.toBeInTheDocument();
  });

  it('shows only the empty "Rate %" field after Custom % and the preview once 13 is typed', async () => {
    const { dialog, user, amount } = await openTax('/entries/new', taxSeed(HST));
    await user.click(chip(dialog, 'Custom %'));
    expect(within(dialog).queryByText('Enter amount to preview the tax')).not.toBeInTheDocument();
    await user.type(amount, '11.30');
    expect(within(dialog).getByLabelText('Rate %')).toHaveValue('');
    expect(within(dialog).queryByText(/Amount \$/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Pre-/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Enter a tax rate/)).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Rate %'), '13');
    expect(within(dialog).getByText('Tax Amount $1.30 CAD')).toBeVisible();
    expect(within(dialog).getByText('Pre-Tax $10.00 CAD · paid $1.30 CAD')).toBeVisible();
    expect(within(dialog).getByText('13% Included')).toBeVisible();
  });

  it('refuses an unreadable Custom rate after Save and stays', async () => {
    const { dialog, user, amount, rows } = await openTax('/entries/new', taxSeed(HST));
    await user.type(amount, '11.30');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(chip(dialog, 'Custom %'));
    await user.type(within(dialog).getByLabelText('Rate %'), 'abc');
    expect(within(dialog).queryByText(/Enter a tax rate/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Enter a tax rate from 0 to 99.99%.')).toBeVisible();
    expect(await rows()).toEqual([]);
  });

  it('writes the rate with its id, label, rate and amount, and a Custom % with neither id nor label', async () => {
    const { dialog, user, amount, rows } = await openTax('/entries/new', taxSeed(HST));
    await user.type(amount, '11.40');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(chip(dialog, 'HST 14%'));
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    await waitFor(async () => {
      expect(await rows()).toHaveLength(1);
    });
    expect(await rows()).toEqual([
      expect.objectContaining({
        amount: 1140,
        tax_rate_id: 'hst',
        tax_label: 'HST',
        tax_rate: 14000,
        tax_amount: 140,
        tax_is_manual: 0,
      }),
    ]);
    const again = within(screen.getByRole('dialog', { name: 'New entry' }));
    await user.type(await again.findByLabelText('Amount'), '11.30');
    await user.click(again.getByRole('button', { name: 'Groceries' }));
    await user.click(again.getByRole('button', { name: 'Custom %' }));
    await user.type(again.getByLabelText('Rate %'), '13');
    await user.click(again.getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await rows()).toHaveLength(2);
    });
    expect((await rows())[1]).toEqual(
      expect.objectContaining({
        amount: 1130,
        tax_rate_id: null,
        tax_label: null,
        tax_rate: 13000,
        tax_amount: 130,
        tax_is_manual: 0,
      }),
    );
  });

  it('keeps an archived rate as the Entry own chip and saves the snapshot', async () => {
    const archived = rateRow('old', 'VAT', 20000, { isArchived: true });
    const entry = taxed({
      taxRateId: 'old',
      taxLabel: 'VAT',
      taxRate: 20000 as never,
      taxAmount: 190 as never,
    });
    const { dialog, user, rows } = await openTax(
      '/entries/e1',
      taxSeed(HST, archived, ...entrySeed([entry])),
      'Edit entry',
    );
    pressed(dialog, 'VAT 20%');
    expect(within(dialog).getByText('VAT Amount $1.90 CAD')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Yesterday' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect((await rows())[0]).toEqual(
        expect.objectContaining({
          tax_rate_id: 'old',
          tax_label: 'VAT',
          tax_rate: 20000,
          tax_amount: 190,
        }),
      );
    });
  });

  it('shows an edited rate snapshot as the first chip, before the live rate', async () => {
    const entry = taxed({ taxRate: 13000 as never, taxAmount: 131 as never });
    const { dialog } = await openTax(
      '/entries/e1',
      taxSeed(HST, ...entrySeed([entry])),
      'Edit entry',
    );
    const group = within(dialog).getByRole('group', { name: 'Tax' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['HST 13%', 'HST 14%', 'No tax', 'Custom %']);
    pressed(dialog, 'HST 13%');
    expect(within(dialog).getByText('HST Amount $1.31 CAD')).toBeVisible();
  });

  it('keeps the snapshot of a rate that is gone', async () => {
    const entry = taxed({
      taxRateId: 'gone',
      taxLabel: 'QST',
      taxRate: 9975 as never,
      taxAmount: 103 as never,
    });
    const { dialog, user, rows } = await openTax(
      '/entries/e1',
      taxSeed(HST, ...entrySeed([entry])),
      'Edit entry',
    );
    pressed(dialog, 'QST 9.975%');
    await user.click(within(dialog).getByRole('button', { name: 'Yesterday' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect((await rows())[0]).toEqual(
        expect.objectContaining({
          tax_rate_id: 'gone',
          tax_label: 'QST',
          tax_rate: 9975,
          tax_amount: 103,
        }),
      );
    });
  });

  it('stores the tax of a USD Account in USD minor units', async () => {
    const usd = accountStatement(
      testAccount({
        id: 'usd' as AccountId,
        name: 'US Account',
        currency: 'USD' as CurrencyCode,
        sortOrder: 7,
      }),
    );
    const { dialog, user, amount, rows } = await openTax('/entries/new', taxSeed(HST, usd));
    await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
    await user.click(await screen.findByRole('option', { name: /US Account/ }));
    await user.type(amount, '11.40');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(chip(dialog, 'HST 14%'));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await rows()).toEqual([
        expect.objectContaining({
          currency: 'USD',
          amount: 1140,
          tax_amount: 140,
          tax_rate: 14000,
        }),
      ]);
    });
  });

  it('wraps at narrow width: chips flex-wrap and every line wraps', async () => {
    const { dialog, amount, user } = await openTax('/entries/new', taxSeed(HST));
    await user.type(amount, '11.40');
    await user.click(chip(dialog, 'HST 14%'));
    const group = within(dialog).getByRole('group', { name: 'Tax' });
    expect(group).toHaveClass('flex-wrap');
    expect(chip(dialog, 'HST 14%')).toHaveClass('whitespace-normal', 'wrap-anywhere', 'max-w-full');
    for (const text of [
      'HST Amount $1.40 CAD',
      'Pre-HST $10.00 CAD · paid $1.40 CAD',
      '14% Included',
    ]) {
      const line = await within(dialog).findByText(text);
      expect(line).toHaveClass('break-words', 'min-w-0');
    }
  });
});
