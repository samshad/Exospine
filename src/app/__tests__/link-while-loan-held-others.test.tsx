/** What still saves while a payment of a Loan is held, and a Loan deleted before the retry (#700). */
import { heldLoanActions } from '@/components/domain/held-loan-actions';
import { entrySeed } from '@/db/testing';
import { loanRow } from '@/db/testing/loan-fixture';
import { type CategoryId, HOME_BOOK_ID, type LoanId } from '@/domain';
import { lateRefusalText } from '@/domain/loans/loan-pay-text';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import { button, inEditor, type KeptApp, press, queryEditor } from './helpers/kept-editor';
import { fillLinked, keepPayAll, loanPayments, openLoanApp, pickLoan } from './helpers/linked-held';
import { startClock } from './helpers/schedule-app';

let opened: KeptApp | undefined;
// The first load of the lazy Loan code takes longer than `settle` waits.
beforeAll(async () => {
  await import('@/db/hooks/save-linked-entry');
});
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

/** December's payment of the car Loan, made by Pay all due. */
const DECEMBER_PAID = [
  'posted 25000 2026-12-12',
  'scheduled 25000 2027-01-05',
  'scheduled 25000 2027-02-05',
  'scheduled 25000 2027-03-05',
];

async function open(more: Parameters<typeof openLoanApp>[0] = []) {
  opened = await openLoanApp(more);
  return opened;
}

const plainRows = (app: KeptApp) =>
  app.query("SELECT amount, loan_id FROM entries WHERE kind = 'standard'");

it('an Entry without a Loan is pressed while a payment is held: both are stored once', async () => {
  const app = await open();
  await keepPayAll(app);
  await fillLinked(app);
  await pickLoan(app, 'No loan');
  await app.user.click(button('Groceries'));
  await press(app);
  expect(app.unsaved()).toBe(2);
  await app.mend();
  await app.settle();
  expect(await plainRows(app)).toEqual([{ amount: 25000, loan_id: null }]);
  expect(await loanPayments(app)).toEqual(DECEMBER_PAID);
  expect(app.unsaved()).toBe(0);
  expect(queryEditor()).toBeNull();
});

it('an Entry for another Loan is pressed: it takes an Installment of that Loan only', async () => {
  // The bike Loan starts two months later, so Pay all due pays the car Loan only.
  const app = await open([
    ...installmentLoanSeed('l2', HOME_BOOK_ID, 'b'),
    { sql: "UPDATE loans SET name = 'Bike loan' WHERE id = 'l2'" },
    {
      sql: `UPDATE entries SET occurred_on = date(occurred_on, '+2 months'),
        due_on = date(due_on, '+2 months') WHERE loan_id = 'l2' AND status = 'scheduled'`,
    },
  ]);
  await keepPayAll(app);
  await fillLinked(app, 'Bike loan');
  expect(button('Save')).toBeEnabled();
  await press(app);
  await app.mend();
  await app.settle();
  expect(await loanPayments(app, 'l2')).toEqual([
    'posted 25000 2026-12-12',
    'scheduled 25000 2027-03-05',
    'scheduled 25000 2027-04-05',
    'scheduled 25000 2027-05-05',
  ]);
  expect(await loanPayments(app)).toEqual(DECEMBER_PAID);
});

it('a changed note on a payment of the held Loan is stored, and no Installment moves', async () => {
  const old = loanRow('p0', 'l1' as LoanId, 'loan-payment', 5000, {
    categoryId: 'cat-transport' as CategoryId,
  });
  const app = await open(entrySeed([old]));
  await keepPayAll(app);
  await app.go('/entries/p0');
  const dialog = within(await screen.findByRole('dialog', { name: 'Edit entry' }));
  await app.settle();
  await app.user.click(dialog.getByRole('button', { name: 'More options' }));
  await app.user.type(dialog.getByLabelText('Note (optional)'), 'Cheque 12');
  expect(button('Save')).toBeEnabled();
  await press(app);
  await app.mend();
  await app.settle();
  expect(await app.query("SELECT note FROM entries WHERE id = 'p0'")).toEqual([
    { note: 'Cheque 12' },
  ]);
  expect(await loanPayments(app)).toEqual(['posted 5000 2026-12-01', ...DECEMBER_PAID]);
});

it.each([false, true])(
  'the Loan is deleted before the retry (editor left: %s): nothing is stored, the hold ends',
  async (isLeft) => {
    const app = await open();
    await fillLinked(app);
    app.refuse();
    await press(app);
    if (isLeft) await app.user.click(button('Cancel'));
    await app.settle();
    await app.meanwhile([
      { sql: "DELETE FROM entries WHERE loan_id = 'l1'" },
      { sql: "DELETE FROM loans WHERE id = 'l1'" },
    ]);
    await app.mend();
    await app.settle();
    expect(await app.query('SELECT id FROM entries')).toEqual([]);
    expect(screen.getAllByText(lateRefusalText('gone'))).toHaveLength(1);
    if (!isLeft) {
      expect(inEditor().getByText(lateRefusalText('gone'))).toHaveAttribute('role', 'alert');
    }
    expect(app.unsaved()).toBe(0);
    expect(heldLoanActions.holdsAny(['pay:l1' as `pay:${LoanId}`])).toBe(false);
  },
);
