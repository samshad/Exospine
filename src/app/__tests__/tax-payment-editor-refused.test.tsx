/** A refused save of a tax payment says why in the open editor, at once (#706). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { amount, dialog, openPayment } from './helpers/tax-payment-editor';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

const account = () => within(dialog()).getByRole('combobox', { name: /Account/ });
const title = () => within(dialog()).getByLabelText<HTMLInputElement>('Title (optional)');

describe('a refused save', () => {
  // The Account it already sits on may be closed: a stored row keeps it, as a Standard Entry does.
  it.each([
    ['closed', "UPDATE accounts SET is_closed = 1 WHERE id = 'second'"],
    ['deleted', "DELETE FROM accounts WHERE id = 'second'"],
    ['moved to another currency', "UPDATE accounts SET currency = 'USD' WHERE id = 'second'"],
  ])('asks for another Account when the chosen one was %s meanwhile', async (_, sql) => {
    const app = await openPayment();
    await app.type('10');
    await app.user.click(account());
    await app.user.click(await screen.findByRole('option', { name: /Savings/ }));
    await app.meanwhile([{ sql }]);
    await app.press('Save');

    expect(within(dialog()).getByText('Choose an account')).toBeVisible();
    expect(account()).not.toHaveTextContent(/Business Chequing|Savings/);
    expect((await amount()).value).toBe('10');
    expect(title().value).toBe('Tax payment, Q3 2026');
    expect(screen.queryByText('Entry saved')).toBeNull();

    await app.user.click(account());
    await app.user.click(await screen.findByRole('option', { name: /Business Chequing/ }));
    await app.press('Save');
    expect(await app.stored()).toMatchObject([{ amount: 1000, account_id: 'biz' }]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says the entry is gone when it was deleted meanwhile, and saves nothing', async () => {
    const app = await openPayment();
    await app.type('10');
    await app.meanwhile([{ sql: "DELETE FROM entries WHERE id = 'tax-1'" }]);
    await app.press('Save');

    expect(await screen.findByText('Could not open the entry. Try again.')).toBeVisible();
    expect(screen.queryByText('Entry saved')).toBeNull();
    expect(await app.stored()).toEqual([]);
  });
});
