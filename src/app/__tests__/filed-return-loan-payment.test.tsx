import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installmentInterestStatements } from '@/db/testing';
import type { CivilDate } from '@/domain';

import { openFiled } from './helpers/filed-app';
import { installmentLoanSeed } from './helpers/installment-seed';
import { setDate, startClock } from './helpers/schedule-app';
import { SHOP, taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock); // today is 2026-12-12
afterEach(() => {
  vi.useRealTimers();
});

const TITLE = 'Change a filed return?';
/** Covers today, so a payment saved now is in a filed period. */
const december = () =>
  taxFiling('dec', {
    periodStart: '2026-12-01' as CivilDate,
    periodEnd: '2027-01-31' as CivilDate,
  });
const loanSeed = () => taxSeed(december(), ...installmentLoanSeed('l1', SHOP.id));
type App = ReturnType<typeof openFiled>;
/** The Loan's payments that are saved as paid. */
const paid = (rows: App['rows']) =>
  rows<{ amount: number }>(
    "SELECT amount FROM entries WHERE kind = 'loan-payment' AND status = 'posted'",
  );
const question = () => screen.findByRole('dialog', { name: TITLE });
const gone = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
  });

async function openPayment(seed = loanSeed()) {
  const app = openFiled('/plan/loans/l1', seed);
  await app.user.click(await screen.findByRole('button', { name: 'Record Payment' }));
  const dialog = await screen.findByRole('dialog', { name: 'Pay loan' });
  const amount = await within(dialog).findByLabelText('Amount');
  await app.user.clear(amount);
  await app.user.type(amount, '100');
  const pay = within(dialog).getByRole('button', { name: 'Pay' });
  return { ...app, dialog, amount, pay };
}

describe('the filed-return question over the Loan payment dialog', () => {
  it('keeps the payment dialog on a click and on Escape, and gives the focus back', async () => {
    const { user, amount, pay, rows } = await openPayment();
    await user.click(pay);
    const asked = await question();
    await user.click(within(asked).getByText(/which you already filed/));
    expect(screen.getByRole('dialog', { name: TITLE })).toBeInTheDocument();
    expect(amount).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await gone();
    expect(screen.getByRole('dialog', { name: 'Pay loan', hidden: true })).toBeInTheDocument();
    expect(amount).toHaveValue('100');
    await waitFor(() => {
      expect(pay).toHaveFocus();
    });
    expect(await paid(rows)).toEqual([]);
  });
});

describe('a payment recorded in the dialog, dated in a filed period (story 109)', () => {
  it('asks with "Save anyway"; "Go back" keeps what was typed and writes nothing', async () => {
    const { user, dialog, amount, pay, rows } = await openPayment();
    await user.click(pay);
    const asked = await question();
    expect(asked).toHaveTextContent('Saving changes that return.');
    await user.click(within(asked).getByRole('button', { name: 'Go back' }));
    await gone();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(amount).toHaveValue('100');
    expect(within(dialog).queryByRole('alert')).toBeNull();
    expect(within(dialog).queryByText(/went wrong|try again|Couldn't/i)).toBeNull();
    expect(screen.queryByText('Payment recorded')).toBeNull();
    expect(await paid(rows)).toEqual([]);

    await user.click(pay);
    await user.click(await screen.findByRole('button', { name: 'Save anyway' }));
    expect(await screen.findByText('Payment recorded')).toBeVisible();
    expect(await paid(rows)).toEqual([{ amount: 10000 }]);
  });

  it('asks nothing when the paid date is in no filed period', async () => {
    const { user, dialog, pay, rows } = await openPayment();
    setDate(dialog, '2026-11-20');
    await user.click(pay);
    expect(await screen.findByText('Payment recorded')).toBeVisible();
    expect(await paid(rows)).toEqual([{ amount: 10000 }]);
  });
});

const NOT_SAID = /Nothing was changed|Payment recorded/;

/** Pays the Installment from `path` by `action`, says "Go back", then saves it anyway. */
async function goBackThenPay(app: App, action: () => Promise<HTMLElement>) {
  const { user, rows } = app;
  await user.click(await action());
  const asked = await question();
  expect(asked).toHaveTextContent('Saving changes that return.');
  expect(within(asked).queryByRole('button', { name: /Mark paid anyway/ })).toBeNull();
  await user.click(within(asked).getByRole('button', { name: 'Go back' }));
  await gone();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(screen.queryByText(NOT_SAID)).toBeNull();
  expect(await paid(rows)).toEqual([]);

  await user.click(await action());
  await user.click(await screen.findByRole('button', { name: 'Save anyway' }));
  expect(await screen.findByText('Payment recorded')).toBeVisible();
  expect(await paid(rows)).toEqual([{ amount: 25000 }]);
}

describe('an Installment paid into a filed period asks too (story 109)', () => {
  it.each([
    ['the Due Strip', '/'],
    ['Scheduled', '/entries/scheduled'],
  ])('from %s', async (_, path) => {
    const app = openFiled(path, loanSeed());
    await goBackThenPay(app, async () => {
      const [first] = await screen.findAllByRole('button', { name: 'Pay now' });
      if (first === undefined) throw new Error('no Pay now');
      return first;
    });
  });

  it('from the editor, which stays open', async () => {
    const app = openFiled('/entries/i2', loanSeed());
    const editor = await screen.findByRole('dialog', { name: 'Edit entry' });
    const markPaid = await within(editor).findByRole('button', { name: 'Mark paid' });
    await goBackThenPay(app, async () => {
      expect(editor).toBeInTheDocument();
      return Promise.resolve(markPaid);
    });
  });
});

describe('a payment with interest on an Account Loan (#811)', () => {
  it('asks, and saves the row with its interest and Category', async () => {
    const { user, pay, rows } = await openPayment([
      ...loanSeed(),
      ...installmentInterestStatements('l1', 'i2'),
    ]);
    await user.click(pay);
    expect(await question()).toHaveTextContent('Saving changes that return.');
    expect(await paid(rows)).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Save anyway' }));
    expect(await screen.findByText('Payment recorded')).toBeVisible();
    expect(
      await rows(
        `SELECT amount, loan_interest_amount, category_id FROM entries
         WHERE kind = 'loan-payment' AND status = 'posted'`,
      ),
    ).toEqual([{ amount: 10000, loan_interest_amount: 4667, category_id: 'cat-other-expense' }]);
  });
});
