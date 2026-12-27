/**
 * The Loan gets another currency or side while the Forgive dialog is open and still shows the old
 * one. The amount left is the same number, but it is not the money the person forgave.
 */
import type { CurrencyCode, Loan } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { editLoan } from './helpers/edit-loan';
import { FLEXIBLE, openLoanPage } from './helpers/loan-action-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const FORGIVE = 'Forgive remaining';

/** Opens the dialog, edits the Loan behind it, then forgives; gives the stored forgiveness. */
async function forgiveAfter(change: Partial<Loan>) {
  const app = await openLoanPage(FLEXIBLE);
  await app.user.click(await screen.findByRole('button', { name: FORGIVE }));
  const dialog = within(await screen.findByRole('dialog', { name: FORGIVE }));
  await dialog.findByText(/1,000\.00/);
  await editLoan({ query: app.query, transaction: app.meanwhile }, change);
  await app.user.click(dialog.getByRole('button', { name: FORGIVE }));
  await app.settle();
  return app.query(
    "SELECT amount, currency FROM entries WHERE loan_id = 'l1' AND kind = 'loan-forgiveness'",
  );
}

it.each<[string, Partial<Loan>]>([
  ['EUR', { currency: 'EUR' as CurrencyCode }],
  ['lent', { direction: 'lent' }],
])('the Loan becomes %s: nothing is forgiven, and it is said', async (_, change) => {
  expect(await forgiveAfter(change)).toEqual([]);
  expect(screen.getAllByText("Couldn't record it. Nothing was changed.")).toHaveLength(1);
});

it('the Loan gets another name: it is forgiven', async () => {
  expect(await forgiveAfter({ name: 'Another name' })).toEqual([
    { amount: 100000, currency: 'CAD' },
  ]);
  expect(screen.queryByRole('dialog')).toBeNull();
});
