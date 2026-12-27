/** A tax payment that holds an equivalent amount shows the Standard editor's field for it (#706). */
import type { CurrencyCode, MinorUnits } from '@/domain';
import { within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { amount, dialog, openPayment, payment } from './helpers/tax-payment-editor';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

const held = () =>
  payment({ equivalentAmount: 8800 as MinorUnits, equivalentCurrency: 'USD' as CurrencyCode });
const field = () => dialog().querySelector<HTMLFieldSetElement>('[data-field="equivalent"]');
const equivalent = () => {
  const input = dialog().querySelector<HTMLInputElement>('#entry-equivalent-amount');
  if (input === null) throw new Error('No equivalent field.');
  return input;
};
const stored = (app: Awaited<ReturnType<typeof openPayment>>) =>
  app.query(
    `SELECT amount, equivalent_amount, equivalent_currency, kind, direction, book_id, tax_filing_id
     FROM entries WHERE id = 'tax-1'`,
  );
const KEPT = { kind: 'tax-settlement', direction: 'outflow', book_id: 'shop', tax_filing_id: 'q3' };

describe('a stored equivalent amount', () => {
  it('is shown, and can be changed and saved', async () => {
    const app = await openPayment(held());
    expect(equivalent().value).toBe('88.00');
    await app.user.clear(equivalent());
    await app.user.type(equivalent(), '90');
    await app.press('Save');
    expect(await stored(app)).toEqual([
      { amount: 12000, equivalent_amount: 9000, equivalent_currency: 'USD', ...KEPT },
    ]);
  });

  it('can be cleared, stays in view until the editor closes, and is saved as none', async () => {
    const app = await openPayment(held());
    await app.press('Clear');
    expect(equivalent().value).toBe('');
    await app.press('Save');
    expect(await stored(app)).toEqual([
      { amount: 12000, equivalent_amount: null, equivalent_currency: null, ...KEPT },
    ]);
  });

  it('says what is wrong with half of one, and saves nothing', async () => {
    const app = await openPayment(held());
    await app.user.clear(equivalent());
    await app.press('Save');
    expect(
      within(dialog()).getByText('Enter both an amount and a currency, or leave both empty.'),
    ).toBeVisible();
    await vi.waitFor(() => {
      expect(equivalent()).toHaveFocus();
    });
    expect(await stored(app)).toMatchObject([{ equivalent_amount: 8800 }]);
  });

  it('is read-only on a Closed Account', async () => {
    await openPayment(held(), {
      more: [{ sql: "UPDATE accounts SET is_closed = 1 WHERE id = 'biz'" }],
    });
    await amount();
    expect(equivalent()).toBeDisabled();
  });

  it('has no field on a payment without one', async () => {
    await openPayment();
    expect(field()).toBeNull();
  });
});
