/** The editor of a saved tax payment or refund (#706). */
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId, CurrencyCode } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { custom } from './helpers/custom-currency';
import { amount, dialog, ID, openPayment, payment } from './helpers/tax-payment-editor';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

const field = (name: string) => within(dialog()).queryByLabelText(name);
const onBiz = (more: object) =>
  accountStatement(testAccount({ id: 'other' as AccountId, name: 'Other', ...more }));

describe('the editor of a tax payment', () => {
  it('shows what can change, and no Category, tax, refund switch or Duplicate', async () => {
    await openPayment();
    expect(within(dialog()).getByText('Tax payment')).toBeVisible();
    expect((await amount()).value).toBe('120.00');
    expect(field('Title (optional)')).toBeEnabled();
    for (const name of ['Category', 'Tax', 'This is a refund', 'Book']) {
      expect(field(name)).toBeNull();
    }
    expect(
      within(dialog()).queryByRole('button', { name: /Duplicate|Copy|More options/ }),
    ).toBeNull();
    expect(within(dialog()).getByRole('button', { name: 'Delete' })).toBeEnabled();
  });

  it('saves amount, date, note and Account; kind, side, Book and filing stay', async () => {
    const app = await openPayment(payment({}, -12000));
    await app.type('99.50');
    const date = dialog().querySelector<HTMLInputElement>('[data-field="date"] input');
    expect(date).not.toBeNull();
    await app.user.type(within(dialog()).getByLabelText('Note (optional)'), 'by cheque');
    await app.user.click(within(dialog()).getByRole('combobox', { name: /Account/ }));
    await app.user.click(await screen.findByRole('option', { name: /Savings/ }));
    await app.press('Save');
    expect(await app.stored()).toMatchObject([
      {
        kind: 'tax-settlement',
        direction: 'inflow',
        amount: 9950,
        account_id: 'second',
        book_id: 'shop',
        tax_filing_id: 'q3',
        note: 'by cheque',
      },
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    ['its filing unmarked', { sql: 'DELETE FROM tax_filings' }],
    ['its Book deleted', { sql: "DELETE FROM books WHERE id = 'shop'" }],
    ['its Book archived', { sql: "UPDATE books SET is_archived = 1 WHERE id = 'shop'" }],
  ])('still opens and saves with %s', async (_, change) => {
    const app = await openPayment(payment(), { more: [change] });
    await app.type('10');
    await app.press('Save');
    expect(await app.stored()).toMatchObject([
      { amount: 1000, tax_filing_id: 'q3', book_id: 'shop' },
    ]);
  });

  it('is read-only on a Closed Account', async () => {
    await openPayment(payment(), {
      more: [{ sql: "UPDATE accounts SET is_closed = 1 WHERE id = 'biz'" }],
    });
    expect(await amount()).toBeDisabled();
    expect(within(dialog()).queryByRole('button', { name: /Save|Delete|Copy/ })).toBeNull();
  });

  it.each([
    ['JPY', 1200, '1200', '1300', 1300],
    ['KWD', 1200, '1.200', '1.250', 1250],
    ['XPT1', 120000, '12.0000', '12.5001', 125001],
  ])('reads and writes an amount in %s', async (code, minor, shown, typed, saved) => {
    const app = await openPayment(payment({ currency: code as CurrencyCode }, minor), {
      more: [
        ...(code === 'XPT1' ? [custom('xpt', 'XPT1', 4)] : []),
        { sql: "UPDATE accounts SET currency = ? WHERE id = 'biz'", params: [code] },
      ],
    });
    expect((await amount()).value).toBe(shown);
    await app.type(typed);
    await app.press('Save');
    expect(await app.stored()).toMatchObject([{ amount: saved }]);
  });

  it('offers only Accounts of its own currency, as a Standard Entry does', async () => {
    const app = await openPayment(payment(), {
      more: [onBiz({ currency: 'USD' as CurrencyCode })],
    });
    await app.user.click(within(dialog()).getByRole('combobox', { name: /Account/ }));
    expect(await screen.findByRole('option', { name: /Savings/ })).toBeVisible();
    expect(screen.queryByRole('option', { name: /Other/ })).toBeNull();
  });

  it.each(['/entries', '/accounts/biz'])('is opened from the tagged row at %s', async (path) => {
    const app = await openPayment(payment(), { path });
    const row = await screen.findByText('Tax payment, Q3 2026');
    // The tag, apart from the title; a list may join it with other words in one line.
    expect(document.body.textContent).toMatch(/Tax payment(?!,)/);
    await app.user.click(row);
    expect((await amount()).value).toBe('120.00');
  });

  it('delete, Undo, Recently Deleted and Restore keep the link to the filing', async () => {
    const app = await openPayment(payment(), { path: '/entries' });
    await app.go(`/entries/${ID}`);
    await amount();
    await app.press('Delete');
    expect(await app.stored()).toEqual([]);
    await app.user.click(await screen.findByRole('button', { name: 'Undo' }));
    await app.settle();
    expect(await app.stored()).toMatchObject([{ tax_filing_id: 'q3', kind: 'tax-settlement' }]);
    await app.go(`/entries/${ID}`);
    await amount();
    await app.press('Delete');
    await app.go('/settings/recently-deleted');
    await app.user.click(await screen.findByRole('button', { name: /^Restore/ }));
    await app.settle();
    expect(await app.stored()).toMatchObject([{ tax_filing_id: 'q3', kind: 'tax-settlement' }]);
  });
});
