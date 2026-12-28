/** #707 rows 1, 2 and 17: a $5,000 Loan typed as $50,000 is corrected after a payment of $500. */
import { moneyText } from '@/test/money-text';
import { screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import {
  accountLoan,
  chequingPayment,
  type FixApp,
  openFix,
  setLoanClock,
} from './helpers/loan-amount-fix-setup';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
setLoanClock();

const TYPED = { principal: 5_000_000 as never };
const CHANGE_THERE = 'Change this on the Loan page.';

async function correct(direction: 'borrowed' | 'lent') {
  const app = await openFix([
    ...accountLoan({ ...TYPED, direction }),
    ...chequingPayment(50000, direction === 'borrowed' ? 'outflow' : 'inflow'),
  ]);
  await app.typeAmount('5000');
  await app.save();
  return app;
}

const owed = (line: string) =>
  screen.findByText((_, node) => node?.tagName === 'P' && node.textContent === line);

async function expectScreens(app: FixApp, balance: string, line: string) {
  await app.go('/plan/loans/loan-1');
  expect(await screen.findByRole('button', { name: /Balance Left/ })).toHaveTextContent(
    '$4,500.00 CAD',
  );
  await app.go('/accounts/acc-chq');
  expect((await screen.findAllByText(moneyText(balance))).length).toBeGreaterThan(0);
  await app.go('/plan/loans');
  expect(await owed(line)).toBeVisible();
}

const stored = (start: string, payment: string) => [
  {
    kind: 'loan-principal',
    status: 'posted',
    direction: start,
    amount: 500000,
    interest: null,
    occurred_on: '2026-12-01',
    account_id: 'acc-chq',
  },
  {
    kind: 'loan-payment',
    status: 'posted',
    direction: payment,
    amount: 50000,
    interest: null,
    occurred_on: '2026-12-05',
    account_id: 'acc-chq',
  },
];

it('row 1: Borrowed: start row, payment, Loan page, Chequing 4,500 and You owe 4,500', async () => {
  const app = await correct('borrowed');
  expect(await app.principal()).toBe(500000);
  expect(await app.rows()).toEqual(stored('inflow', 'outflow'));
  await expectScreens(app, '$4,500.00 CAD', "You owe $4,500.00 CAD · You're owed $0.00 CAD");
});

it('row 2: Lent: Chequing goes from -49,500 to -4,500 and 4,500 is owed to you', async () => {
  const app = await correct('lent');
  expect(await app.principal()).toBe(500000);
  expect(await app.rows()).toEqual(stored('outflow', 'inflow'));
  await expectScreens(app, '−$4,500.00 CAD', "You owe $0.00 CAD · You're owed $4,500.00 CAD");
});

it('row 17: the Entry sheet of the start row shows the new amount, still locked', async () => {
  const app = await correct('borrowed');
  const [start] = await app.query<{ id: string }>(
    "SELECT id FROM entries WHERE loan_id = 'loan-1' AND kind = 'loan-principal'",
  );
  await app.go(`/entries/${start?.id ?? ''}`);
  const sheet = within(await screen.findByRole('dialog', { name: 'Edit entry' }));
  const amount = await sheet.findByLabelText<HTMLInputElement>('Amount');
  expect(amount.value.replace(/,/g, '')).toMatch(/^5000(\.00)?$/);
  expect(amount).toBeDisabled();
  expect(sheet.getByText(CHANGE_THERE)).toBeVisible();
  expect(sheet.queryByRole('button', { name: 'Save' })).toBeNull();
});
