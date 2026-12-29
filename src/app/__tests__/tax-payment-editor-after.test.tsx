/** What a tax payment's edit changes elsewhere, and what its filing and Book may go through (#706). */
import type { CivilDate, CurrencyCode, MinorUnits } from '@/domain';
import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PAGE } from './helpers/tax-filing-screen';
import { amount, dialog, ID, openPayment, payment } from './helpers/tax-payment-editor';
import { paidLinesShown } from './helpers/tax-payment-seed';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('after a tax payment', () => {
  it('has a new amount and date, "Paid" on the Tax page follows the amount', async () => {
    const app = await openPayment();
    await app.type('10');
    fireEvent.change(within(dialog()).getByLabelText('Pick a date'), {
      target: { value: '2026-02-03' },
    });
    await app.press('Save');
    expect(await app.stored()).toMatchObject([
      { amount: 1000, occurred_on: '2026-02-03', tax_filing_id: 'q3', book_id: 'shop' },
    ]);

    await app.go(PAGE);
    await vi.waitFor(() => {
      expect(paidLinesShown()).toEqual([expect.stringMatching(/^Paid \$10\.00 CAD/)]);
    });
  });

  it('saves the title and the time', async () => {
    vi.setSystemTime(new Date('2026-12-12T18:30:00Z')); // 14:30 in Halifax
    const app = await openPayment(payment({ occurredOn: '2026-12-10' as CivilDate }));
    const title = within(screen.getByRole('dialog')).getByLabelText('Title (optional)');
    await app.user.clear(title);
    await app.user.type(title, 'Paid at the counter');
    await app.press('Edit time');
    await app.press('Save');
    expect(await app.query('SELECT title, time_of_day FROM entries')).toEqual([
      { title: 'Paid at the counter', time_of_day: 52200 },
    ]);
  });

  // A CSV file or a Backup can bring one in; the Standard editor keeps it when the amount changes.
  it('keeps a stored equivalent amount when the amount changes', async () => {
    const app = await openPayment(
      payment({ equivalentAmount: 8800 as MinorUnits, equivalentCurrency: 'USD' as CurrencyCode }),
    );
    await app.type('10');
    await app.press('Save');
    expect(
      await app.query('SELECT amount, equivalent_amount, equivalent_currency FROM entries'),
    ).toEqual([{ amount: 1000, equivalent_amount: 8800, equivalent_currency: 'USD' }]);
  });

  it('opens and saves once its filing was unmarked and deleted for good', async () => {
    const app = await openPayment(undefined, { path: PAGE });
    await app.user.click(await screen.findByRole('button', { name: /^Q3 2026, / }));
    await app.user.click(await screen.findByRole('button', { name: /^Unmark, / }));
    await app.settle();
    await app.go('/settings/recently-deleted');
    await app.user.click(await screen.findByRole('button', { name: /^Delete forever/ }));
    await app.user.click(
      within(await screen.findByRole('dialog', { name: 'Delete forever?' })).getByRole('button', {
        name: 'Delete forever',
      }),
    );
    await app.settle();
    expect(await app.query('SELECT id FROM tax_filings')).toEqual([]);

    await app.go(`/entries/${ID}`);
    await amount();
    await app.type('10');
    await app.press('Save');
    expect(await app.stored()).toMatchObject([{ amount: 1000, tax_filing_id: 'q3' }]);
  });

  it('keeps its Book: the app does not delete a Book that holds it', async () => {
    const app = await openPayment(undefined, { path: '/settings/books/shop' });
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await app.press('Delete');
    expect(await screen.findByText(/^Can't delete/)).toBeVisible();
    expect(screen.getByText(/1 entry/)).toBeVisible();
    expect(await app.query("SELECT id FROM books WHERE id = 'shop'")).toHaveLength(1);
  });
});
