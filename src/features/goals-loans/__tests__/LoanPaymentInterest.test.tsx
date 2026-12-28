/** Interest or fees in the payment dialog of an Account Loan (#811). */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { failReads } from '@/db/testing';
import type { CategoryId, MinorUnits } from '@/domain';

import { accountLoan, openLoanDialog, paidRow } from './loan-dialog-host';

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

const INTEREST = 'Interest or fees in this payment';
const UNDER = 'Count interest and fees under';
const COUNT_IT = 'Yes, count it as interest or fees';
const NO_CATEGORY = 'There is no category for these payments yet. Add one first.';
const QUESTION = /^Only \$320\.00 CAD left\. Is the other \$560\.00 CAD interest or fees\?$/;

const amount = () => screen.getByLabelText('Amount');
const interest = () => screen.getByLabelText(INTEREST);
const pay = () => screen.getByRole('button', { name: /^(Pay|Collect)$/ });
const picker = () => screen.queryByText(UNDER);
const line = () => screen.queryByText(/goes to the loan\./);
const ready = () => screen.findByLabelText('Amount');
const payments = <T extends { kind: string; status: string }>(rows: T[]) =>
  rows.filter((row) => row.kind === 'loan-payment' && row.status === 'posted');
/** The payments made here, without the 680.00 seeded before. */
const made = <T extends { kind: string; status: string; amount: number }>(rows: T[]) =>
  payments(rows).filter((row) => row.amount !== 68000);

/** $320.00 left of a $1,000.00 Loan. */
const nearlyPaid = () => accountLoan({ principal: 100000 as MinorUnits });

/** 680.00 of it paid. */
const openNearlyPaid = () => {
  const loan = nearlyPaid();
  return openLoanDialog('pay', loan, { after: paidRow(loan, 68000) });
};

/** An Installments Account Loan whose soonest waiting Installment has 46.67 of interest. */
const planned = () => {
  const loan = accountLoan({
    planKind: 'installments',
    installmentCount: 4,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: '2027-01-10' as never,
    interestCategoryId: 'cat-transport' as CategoryId,
  });
  const after = [
    {
      sql: `UPDATE entries SET amount = 88000, loan_interest_amount = 4667,
        category_id = 'cat-transport' WHERE id = 'waiting-01'`,
    },
  ];
  return { loan, after };
};

describe('paying interest with a payment', () => {
  it('stores amount, interest, Category and the Loan Category, and asks once', async () => {
    const loan = accountLoan();
    const { user, rows, loanCategory } = await openLoanDialog('pay', loan);
    await user.type(await ready(), '880');
    await user.type(interest(), '46.67');
    expect(await screen.findByText('$833.33 CAD goes to the loan.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Transport' }));
    await user.click(pay());
    await screen.findByText('Payment recorded');
    expect(payments(await rows())).toMatchObject([
      { amount: 88000, loan_interest_amount: 4667, category_id: 'cat-transport' },
    ]);
    expect(await loanCategory()).toBe('cat-transport');

    await user.click(screen.getByRole('button', { name: 'Open again' }));
    await user.type(await ready(), '880');
    await user.type(interest(), '10');
    await waitFor(() => {
      expect(pay()).toBeEnabled();
    });
    expect(picker()).toBeNull();
  });

  it('stores the interest of a Lent Loan as Income', async () => {
    const { user, rows, loanCategory } = await openLoanDialog(
      'pay',
      accountLoan({ direction: 'lent' }),
    );
    await user.type(await ready(), '880');
    await user.type(interest(), '46.67');
    expect(screen.queryByRole('button', { name: 'Transport' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Salary' }));
    await user.click(pay());
    await screen.findByText('Payment recorded');
    expect(payments(await rows())).toMatchObject([
      { loan_interest_amount: 4667, category_id: 'cat-salary' },
    ]);
    expect(await loanCategory()).toBe('cat-salary');
  });

  it('keeps the interest field with "No account"', async () => {
    const { user, rows } = await openLoanDialog('pay', accountLoan());
    await user.type(await ready(), '880');
    await user.click(screen.getByRole('combobox', { name: 'Pay from' }));
    await user.click(await screen.findByRole('option', { name: /No account/ }));
    await user.type(interest(), '46.67');
    await user.click(screen.getByRole('button', { name: 'Transport' }));
    await user.click(pay());
    await screen.findByText('Payment recorded');
    expect(payments(await rows())).toMatchObject([
      { account_id: null, loan_interest_amount: 4667 },
    ]);
  });
});

describe('what the interest field takes', () => {
  it.each(['', '0'])('"%s" stores no interest and asks no Category', async (typed) => {
    const { user, rows, loanCategory } = await openLoanDialog('pay', accountLoan());
    await user.type(await ready(), '880');
    if (typed !== '') await user.type(interest(), typed);
    expect(picker()).toBeNull();
    expect(line()).toBeNull();
    await user.click(pay());
    await screen.findByText('Payment recorded');
    expect(payments(await rows())).toMatchObject([
      { amount: 88000, loan_interest_amount: null, category_id: null },
    ]);
    expect(await loanCategory()).toBeNull();
  });

  it('takes all of the payment as interest and leaves the balance', async () => {
    const { user, rows } = await openNearlyPaid();
    await user.type(await ready(), '300');
    await user.type(interest(), '300');
    expect(await screen.findByText('$0.00 CAD goes to the loan.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Transport' }));
    await user.click(pay());
    await screen.findByText('Payment recorded');
    expect(made(await rows())).toMatchObject([{ amount: 30000, loan_interest_amount: 30000 }]);
    await user.click(screen.getByRole('button', { name: 'Open again' }));
    await user.type(await ready(), '320.01');
    expect(await screen.findByText(/^Only \$320\.00 CAD left\. Is the other/)).toBeVisible();
  });

  it('refuses $900.00 of $880.00 at once, and says why once the field is left', async () => {
    const { user } = await openLoanDialog('pay', accountLoan());
    await user.type(await ready(), '880');
    await user.type(interest(), '900');
    expect(pay()).toBeDisabled();
    const text = "Interest or fees can't be more than the payment.";
    await user.tab();
    expect(await screen.findByText(text)).toBeVisible();
    expect(interest()).toHaveAccessibleDescription(new RegExp(text));
  });

  it('refuses "abc"', async () => {
    const { user } = await openLoanDialog('pay', accountLoan());
    await user.type(await ready(), '880');
    fireEvent.change(interest(), { target: { value: 'abc' } });
    expect(interest()).toHaveValue('abc');
    expect(pay()).toBeDisabled();
    await user.tab();
    expect(interest()).toBeInvalid();
    expect(interest()).toHaveAccessibleDescription(/Enter a number/);
  });

  it('chooses no Category itself and keeps Pay off until one is chosen', async () => {
    const { user, rows } = await openLoanDialog('pay', accountLoan());
    await user.type(await ready(), '880');
    await user.type(interest(), '46.67');
    expect(picker()).toBeVisible();
    expect(screen.getByText('Choose a category')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Transport', pressed: true })).toBeNull();
    expect(pay()).toBeDisabled();
    await user.click(pay());
    expect(made(await rows())).toHaveLength(0);
  });

  it('says there is no category, and pays once the interest is cleared', async () => {
    const { user } = await openLoanDialog('pay', accountLoan(), {
      after: [{ sql: "UPDATE categories SET is_archived = 1 WHERE kind = 'expense'" }],
    });
    await user.type(await ready(), '880');
    await user.type(interest(), '46.67');
    expect(await screen.findByText(NO_CATEGORY)).toBeVisible();
    expect(pay()).toBeDisabled();
    await user.clear(interest());
    expect(pay()).toBeEnabled();
    expect(screen.queryByText(NO_CATEGORY)).toBeNull();
  });

  it('draws no form while the Categories are read', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((done) => {
      release = done;
    });
    let asked = 0;
    await openLoanDialog('pay', accountLoan(), {
      onClient: (client) => {
        const query = client.query.bind(client);
        client.query = async (sql, params) => {
          if (sql.includes('FROM categories')) {
            asked += 1;
            await held;
          }
          return query(sql, params);
        };
      },
    });
    await waitFor(() => {
      expect(asked).toBeGreaterThan(0);
    });
    await act(() => new Promise<void>((done) => setTimeout(done, 100)));
    expect(screen.queryByLabelText('Amount')).toBeNull();
    release();
    expect(await ready()).toBeVisible();
  });

  it('says the Loan could not load when the Categories cannot be read', async () => {
    await openLoanDialog('pay', accountLoan(), {
      onClient: (client) => {
        failReads(client, 'FROM categories', 100);
      },
    });
    expect(
      await screen.findByText('Could not load this loan.', undefined, { timeout: 4000 }),
    ).toBeVisible();
    expect(screen.queryByLabelText('Amount')).toBeNull();
  });
});

describe('a payment above what is left', () => {
  it('asks, fills the field on a press, saves nothing until Pay', async () => {
    const { user, rows } = await openNearlyPaid();
    await user.type(await ready(), '880');
    expect(await screen.findByText(QUESTION)).toBeVisible();
    expect(pay()).toBeDisabled();
    await user.click(screen.getByRole('button', { name: COUNT_IT }));
    expect(interest()).toHaveValue('560.00');
    expect(interest()).toHaveFocus();
    expect(made(await rows())).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Transport' }));
    await user.click(pay());
    await screen.findByText('Payment recorded');
    expect(made(await rows())).toMatchObject([{ amount: 88000, loan_interest_amount: 56000 }]);
    await user.click(screen.getByRole('button', { name: 'Open again' }));
    expect(await screen.findByText('This loan is already settled.')).toBeVisible();
  });

  it('keeps $8,800.00 refused until the button is pressed', async () => {
    const { user, rows } = await openNearlyPaid();
    await user.type(await ready(), '8800{Enter}');
    expect(
      await screen.findByText(/Is the other \$8,480\.00 CAD interest or fees\?$/),
    ).toBeVisible();
    expect(interest()).toHaveValue('');
    expect(pay()).toBeDisabled();
    await user.click(pay());
    expect(made(await rows())).toHaveLength(0);
  });

  it('gives $560.00 in one press when $100.00 was typed', async () => {
    const { user } = await openNearlyPaid();
    await user.type(await ready(), '880');
    await user.type(interest(), '100');
    expect(await screen.findByText(QUESTION)).toBeVisible();
    await user.click(screen.getByRole('button', { name: COUNT_IT }));
    expect(interest()).toHaveValue('560.00');
  });

  it('asks the question above its button when the date is also in the future', async () => {
    const { user } = await openNearlyPaid();
    await user.type(await ready(), '880');
    const date = within(screen.getByRole('group', { name: 'Date' }));
    fireEvent.change(date.getByLabelText('Pick a date'), { target: { value: '2027-01-05' } });
    const question = await screen.findByText(QUESTION);
    const button = screen.getByRole('button', { name: COUNT_IT });
    expect(
      question.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(pay()).toBeDisabled();
  });

  it('asks nothing on a settled Loan', async () => {
    const loan = nearlyPaid();
    const { user } = await openLoanDialog('pay', loan, { after: paidRow(loan, 100000) });
    expect(await screen.findByText('This loan is already settled.')).toBeVisible();
    await user.type(amount(), '880');
    expect(screen.queryByRole('button', { name: COUNT_IT })).toBeNull();
    expect(pay()).toBeDisabled();
  });
});

describe('the planned interest of a waiting Installment', () => {
  it('opens in the field with no error, and shows none while "8" and "88" are typed', async () => {
    const { loan, after } = planned();
    const { user } = await openLoanDialog('pay', loan, { after });
    await ready();
    await waitFor(() => {
      expect(interest()).toHaveValue('46.67');
    });
    expect(amount()).toHaveValue('');
    expect(pay()).toBeDisabled();
    expect(line()).toBeNull();
    const text = "Interest or fees can't be more than the payment.";
    expect(screen.queryByText(text)).toBeNull();
    await user.type(amount(), '8');
    expect(pay()).toBeDisabled();
    expect(screen.queryByText(text)).toBeNull();
    await user.type(amount(), '8');
    expect(screen.queryByText(text)).toBeNull();
    expect(screen.getByText('$41.33 CAD goes to the loan.')).toBeVisible();
    await user.clear(amount());
    await user.type(amount(), '8');
    await user.tab();
    expect(await screen.findByText(text)).toBeVisible();
  });

  it('pays without interest once it is cleared', async () => {
    const { loan, after } = planned();
    const { user, rows } = await openLoanDialog('pay', loan, { after });
    await ready();
    await waitFor(() => {
      expect(interest()).toHaveValue('46.67');
    });
    await user.clear(interest());
    expect(interest()).toHaveValue('');
    await user.type(amount(), '250');
    await user.click(pay());
    await screen.findByText('Payment recorded');
    expect(made(await rows())).toMatchObject([{ amount: 25000, loan_interest_amount: null }]);
  });
});
