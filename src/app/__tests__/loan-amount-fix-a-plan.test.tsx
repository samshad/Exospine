/** #707 rows 4 to 6: the waiting Installments of a corrected amount, and its floor. */
import { entrySeed, loanRow } from '@/db/testing';
import type { CategoryId, LoanId, MinorUnits } from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import {
  accountLoan,
  chequingPayment,
  firstPaid,
  installments,
  openFix,
  setLoanClock,
  waitingOf,
} from './helpers/loan-amount-fix-setup';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
setLoanClock();

const DUE = [
  '2027-01-05',
  '2027-02-05',
  '2027-03-05',
  '2027-04-05',
  '2027-05-05',
  '2027-06-05',
  '2027-07-05',
  '2027-08-05',
  '2027-09-05',
  '2027-10-05',
  '2027-11-05',
];
/** $11,900.00 over the eleven that wait. */
const SHARES = [...Array<number>(10).fill(108182), 108180];
const ONE_OF_TWELVE = { ...installments(12, '2026-12-05'), principal: 120000 as MinorUnits };

it('row 4: 11 wait from the same date, ten of 1,081.82 and 1,081.80; the preview says so', async () => {
  const app = await openFix([...accountLoan(ONE_OF_TWELVE), firstPaid]);
  const before = await waitingOf(app);
  expect(before.map((row) => [row.occurred_on, row.amount])).toEqual(
    DUE.map((due) => [due, 10000]),
  );
  await app.typeAmount('12000');
  const preview = screen.getByTestId('installment-preview');
  expect(preview).toHaveTextContent('11 installments of $1,081.82 CAD (last $1,081.80 CAD)');
  expect(preview).toHaveTextContent('Jan 5, 2027 to Nov 5, 2027');
  expect(await waitingOf(app)).toEqual(before);
  await app.save();
  const after = await waitingOf(app);
  expect(after.map((row) => [row.occurred_on, row.amount])).toEqual(
    DUE.map((due, i) => [due, SHARES[i]]),
  );
  expect(after.reduce((sum, row) => sum + row.amount, 0)).toBe(1190000);
  expect(await app.principal()).toBe(1200000);
});

it('row 5: 12,000 is refused at "You pay each time"; with 1,100 there it saves', async () => {
  const app = await openFix([
    ...accountLoan({
      ...ONE_OF_TWELVE,
      interestCategoryId: 'cat-other-expense' as CategoryId,
      installmentPaymentAmount: 11000 as MinorUnits,
    }),
    firstPaid,
  ]);
  const before = await app.rows();
  expect(before.filter((row) => row.status === 'posted').slice(1)).toMatchObject([
    { kind: 'loan-payment', amount: 11000, interest: 1000 },
  ]);
  const pay = () => app.editor().getByLabelText<HTMLInputElement>('You pay each time');
  await app.typeAmount('12000');
  await app.user.click(pay());
  await app.user.tab();
  expect(pay()).toHaveAccessibleDescription(
    /Each payment must be at least \$1,081\.82 CAD to pay back the loan\./,
  );
  await app.save();
  expect(await app.rows()).toEqual(before);
  expect(await app.principal()).toBe(120000);
  await app.user.clear(pay());
  await app.user.type(pay(), '1100');
  await app.save();
  const waiting = await waitingOf(app);
  expect(waiting.map((row) => [row.occurred_on, row.amount, row.interest])).toEqual(
    DUE.map((due, i) => [due, 110000, 110000 - (SHARES[i] ?? 0)]),
  );
});

const FLOOR = 'Enter at least what was already paid or forgiven';

it('row 6: an Installments Loan with 500 paid refuses 499.99 and settles at 500', async () => {
  const app = await openFix([
    ...accountLoan({ ...installments(4, '2026-12-05'), principal: 200000 as MinorUnits }),
    firstPaid,
  ]);
  const before = await app.rows();
  expect(await waitingOf(app)).toHaveLength(3);
  await app.typeAmount('499.99');
  expect(app.amount()).toHaveAccessibleDescription(new RegExp(FLOOR));
  await app.save();
  expect(await app.rows()).toEqual(before);
  expect(await app.principal()).toBe(200000);
  await app.typeAmount('500');
  expect(app.editor().queryByText(FLOOR)).toBeNull();
  await app.save();
  await waitFor(async () => {
    expect((await app.rows()).map((row) => [row.kind, row.status, row.amount])).toEqual([
      ['loan-principal', 'posted', 50000],
      ['loan-payment', 'posted', 50000],
    ]);
  });
  await app.go('/plan/loans/loan-1');
  expect(await screen.findByRole('button', { name: /Balance Left/ })).toHaveTextContent(
    '$0.00 CAD',
  );
});

it('row 6: with "Borrow more" 100 on a Flexible Loan the floor is 400', async () => {
  const app = await openFix([
    ...accountLoan(),
    ...chequingPayment(50000),
    ...entrySeed([
      loanRow('more-1', 'loan-1' as LoanId, 'loan-principal', 10000, {
        direction: 'inflow',
        accountId: 'acc-chq' as never,
        occurredOn: '2026-12-08' as never,
      }),
    ]),
  ]);
  const before = await app.rows();
  await app.typeAmount('399.99');
  expect(app.amount()).toHaveAccessibleDescription(/Enter at least \$400\.00 CAD/);
  await app.save();
  expect(await app.rows()).toEqual(before);
  await app.typeAmount('400');
  await app.save();
  expect((await app.rows()).map((row) => row.amount)).toEqual([40000, 50000, 10000]);
});
