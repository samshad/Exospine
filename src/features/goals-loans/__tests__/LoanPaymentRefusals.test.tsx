import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { accountLoan, installments, lent, openLoanDialog, paidRow } from './loan-dialog-host';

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

const amountField = () => screen.getByLabelText('Amount');
const submit = () => screen.getByRole('button', { name: /^Collect$/ });
const payments = (rows: { kind: string }[]) => rows.filter((row) => row.kind === 'loan-payment');

describe('Collect payment refusals (story 84)', () => {
  it('refuses an amount above what is left with "Only <amount> left" and writes nothing', async () => {
    const { user, rows } = await openLoanDialog('pay', lent());
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '1000.01');
    expect(await screen.findByText(/^Only \$1,000\.00 CAD left$/)).toBeVisible();
    expect(submit()).toBeDisabled();
    await user.click(submit());
    expect(payments(await rows())).toHaveLength(0);
    await user.clear(amountField());
    await user.type(amountField(), '1000');
    expect(screen.queryByText(/^Only /)).toBeNull();
    expect(submit()).toBeEnabled();
  });

  it('counts only what is left after earlier payments', async () => {
    const loan = lent();
    const { user } = await openLoanDialog('pay', loan, { after: paidRow(loan, 40000) });
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '600.01');
    expect(await screen.findByText(/^Only \$600\.00 CAD left$/)).toBeVisible();
  });

  it('shows "Enter a payment amount." once the field is left empty, and not before', async () => {
    const { user } = await openLoanDialog('pay', lent());
    await screen.findByLabelText('Amount');
    expect(screen.queryByText('Enter a payment amount.')).toBeNull();
    await user.click(amountField());
    await user.tab();
    expect(await screen.findByText('Enter a payment amount.')).toBeVisible();
    expect(submit()).toBeDisabled();
  });

  it('keeps Collect off for zero, with no separate text', async () => {
    const { user } = await openLoanDialog('pay', lent());
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '0');
    await user.tab();
    expect(submit()).toBeDisabled();
    expect(screen.queryByText('Enter a payment amount.')).toBeNull();
  });

  it('says why 12,50 is refused once the field is left, and not while typing', async () => {
    const { user } = await openLoanDialog('pay', lent());
    await user.type(await screen.findByLabelText('Amount'), '12,50');
    expect(amountField()).toBeValid();
    await user.tab();
    expect(amountField()).toBeInvalid();
    expect(amountField()).toHaveAccessibleDescription(
      /Enter a number, or a sum like 12\.50\+3\.20/,
    );
    expect(submit()).toBeDisabled();
    await user.clear(amountField());
    expect(await screen.findByText('Enter a payment amount.')).toBeVisible();
    await user.type(amountField(), '12.50');
    expect(amountField()).toBeValid();
    expect(submit()).toBeEnabled();
  });

  it('refuses a payment on a settled Loan with "This loan is already settled."', async () => {
    const loan = lent();
    const { user } = await openLoanDialog('pay', loan, { after: paidRow(loan, 100000) });
    expect(await screen.findByText('This loan is already settled.')).toBeVisible();
    await user.type(amountField(), '1');
    expect(submit()).toBeDisabled();
  });

  it('says "Could not load this loan." when the Loan is not there, and closes', async () => {
    const { user } = await openLoanDialog('pay', lent(), { absent: true });
    expect(await screen.findByText('Could not load this loan.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('The dialog closed')).toBeVisible();
  });
});

describe('Recording on an Installments Loan (02 §4.8.7)', () => {
  it('pays the soonest waiting Installment; the shortfall goes on the last other one', async () => {
    const { user, rows } = await openLoanDialog('pay', installments());
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '100');
    await user.click(submit());
    await screen.findByText('Payment recorded');
    const waiting = (await rows()).filter((row) => row.status === 'scheduled');
    expect(waiting.map((row) => row.amount)).toEqual([25000, 25000, 40000]);
  });

  it('removes every waiting Installment when the payment settles the Loan', async () => {
    const { user, rows } = await openLoanDialog('pay', installments());
    await screen.findByLabelText('Amount');
    await user.type(amountField(), '1000');
    await user.click(submit());
    await screen.findByText('Payment recorded');
    expect((await rows()).filter((row) => row.status === 'scheduled')).toHaveLength(0);
  });
});

const INTEREST = 'Interest or fees in this payment';
const COUNT_IT = 'Yes, count it as interest or fees';
/** $320.00 left of a $1,000.00 Loan. */
const nearly = (over: Parameters<typeof accountLoan>[0] = {}) =>
  accountLoan({ principal: 100000 as never, direction: 'lent', ...over });

describe('interest and what is left (#811)', () => {
  it('a No-account Loan has no interest field and no button, only "Only $320.00 left"', async () => {
    const loan = lent();
    const { user } = await openLoanDialog('pay', loan, { after: paidRow(loan, 68000) });
    await user.type(await screen.findByLabelText('Amount'), '880');
    expect(await screen.findByText(/^Only \$320\.00 CAD left$/)).toBeVisible();
    expect(screen.queryByLabelText(INTEREST)).toBeNull();
    expect(screen.queryByRole('button', { name: COUNT_IT })).toBeNull();
  });

  it('an Account Loan reads the question', async () => {
    const loan = nearly();
    const { user } = await openLoanDialog('pay', loan, { after: paidRow(loan, 68000) });
    await user.type(await screen.findByLabelText('Amount'), '880');
    expect(
      await screen.findByText('Only $320.00 CAD left. Is the other $560.00 CAD interest or fees?'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: COUNT_IT })).toBeEnabled();
    expect(submit()).toBeDisabled();
  });

  it('a settled Account Loan says so, asks nothing and keeps Collect off', async () => {
    const loan = nearly();
    const { user } = await openLoanDialog('pay', loan, { after: paidRow(loan, 100000) });
    expect(await screen.findByText('This loan is already settled.')).toBeVisible();
    await user.type(amountField(), '880');
    expect(screen.queryByText(/interest or fees\?$/)).toBeNull();
    expect(screen.queryByRole('button', { name: COUNT_IT })).toBeNull();
    expect(submit()).toBeDisabled();
  });
});
