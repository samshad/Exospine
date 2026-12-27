/**
 * A Loan gets another currency or side before a payment is written: the payment was kept by the
 * Save Tracker, or the screen still shows the old Loan when it is pressed. 250 USD must not become
 * 250 EUR, nor money out become money in.
 */
import type { CurrencyCode, Loan } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { editLoan } from './helpers/edit-loan';
import { openPayment, type Way } from './helpers/payment-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const NOT_RECORDED =
  'This payment was not recorded. Look at your payments before you record it again.';
const EUR: Partial<Loan> = { currency: 'EUR' as CurrencyCode };
/** The Loan of `openPayment` is borrowed. */
const LENT: Partial<Loan> = { direction: 'lent' };

/** Pays in one `way` while storage refuses, edits the Loan as its editor does, then storage works. */
async function paidThenEdited(way: Way, change: Partial<Loan>) {
  const app = await openPayment(way);
  const { writes } = app.storage;
  const works = writes.transaction.bind(writes);
  writes.transaction = () => Promise.reject(new Error('disk full'));
  await app.press();
  await app.settle();
  const line = app.said();
  app.forget();
  writes.transaction = works;
  await editLoan(app.storage.writes, change);
  await app.retry();
  await app.settle();
  return { ...app, line };
}

it.each([
  ['Record payment', 'EUR', EUR, [NOT_RECORDED]],
  ['Record payment', 'lent', LENT, [NOT_RECORDED]],
  ['Pay now', 'EUR', EUR, [NOT_RECORDED]],
  ['Pay now', 'lent', LENT, [NOT_RECORDED]],
  ['Pay all due', 'EUR', EUR, [NOT_RECORDED]],
  // Nobody pressed, so nobody is told; the Installment stays due.
  ['Auto-pay', 'EUR', EUR, []],
  ['Auto-pay', 'lent', LENT, []],
] as const)('%s kept, then the Loan is %s: nothing is written', async (way, _, change, says) => {
  const { counts, said, line } = await paidThenEdited(way, change);
  expect(line).toContain('1 change not saved. Retrying…');
  expect(await counts()).toEqual({ paid: 0, waiting: 4 });
  expect(said()).toEqual(says);
});

it.each(['Record payment', 'Pay now'] as const)(
  '%s kept, then only the name of the Loan changes: it is recorded',
  async (way) => {
    const { counts, said } = await paidThenEdited(way, { name: 'Another name' });
    expect(await counts()).toEqual({ paid: 1, waiting: 3 });
    expect(said()).toEqual([]);
  },
);

describe.each(['Record payment', 'Pay now', 'Pay all due', 'Mark paid'] as const)(
  '%s, the Loan changed since the screen read it',
  (way) => {
    it.each([
      ['EUR', EUR],
      ['lent', LENT],
    ])('to %s: nothing is written, and it is said', async (_, change) => {
      const { storage, press, settle, counts, said } = await openPayment(way);
      await editLoan(storage.writes, change);
      expect(await press()).toBe('pressed');
      await settle();
      expect(await counts()).toEqual({ paid: 0, waiting: 4 });
      expect(screen.getAllByText(NOT_RECORDED)).toHaveLength(1);
      // The run counts it too, as it does every refusal.
      expect(said().filter((line) => line !== NOT_RECORDED)).toEqual(
        way === 'Pay all due' ? ['Paid 0 entries. 1 could not be paid.'] : [],
      );
    });

    it('to another name: it is recorded', async () => {
      const { storage, press, settle, counts } = await openPayment(way);
      await editLoan(storage.writes, { name: 'Another name' });
      await press();
      await settle();
      expect(await counts()).toEqual({ paid: 1, waiting: 3 });
      expect(screen.queryByText(NOT_RECORDED)).toBeNull();
    });
  },
);
