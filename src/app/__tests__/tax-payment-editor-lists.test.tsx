/** A tax refund carries its own tag in every list that shows it (#706). */
import { entrySeed } from '@/db/testing';
import type { EntryId } from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { amount, openPayment, payment } from './helpers/tax-payment-editor';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

const month = () => new Date().toLocaleDateString('en-CA').slice(0, 7);

describe('the tag of a tax refund', () => {
  it.each([
    ['Recent Activity', () => '/'],
    ['Entries', () => '/entries'],
    ['the Account', () => '/accounts/biz'],
    ['the Monthly Ledger', () => `/reports/monthly-ledger?period=${month()}`],
  ])('reads "Tax refund" in %s', async (_, path) => {
    await openPayment(payment({ direction: 'inflow', title: 'From the office' }), {
      path: path(),
    });
    expect((await screen.findAllByText('From the office'))[0]).toBeVisible();
    // A list may join the tag with other words in one line.
    expect(document.body.textContent).toContain('Tax refund');
    expect(document.body.textContent).not.toContain('Tax payment');
  });

  it('is found by a typed search with its tag, and opens from there', async () => {
    const app = await openPayment(payment({ direction: 'inflow', title: 'From the office' }), {
      path: '/entries',
      more: entrySeed([payment({ id: 'other' as EntryId, title: 'Something else' })]),
    });
    await screen.findByText('Something else');
    await app.user.type(screen.getByPlaceholderText(/^Search by name/), 'office');
    await waitFor(() => {
      expect(screen.queryByText('Something else')).toBeNull();
    });
    await screen.findByText('From the office');
    expect(document.body.textContent).toContain('Tax refund');
    await app.user.click(screen.getByText('From the office'));
    expect((await amount()).value).toBe('120.00');
  });
});
