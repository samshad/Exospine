/** #707 row 18: a counted balance is asked about after the amount of an account Loan is corrected. */
import { createLoanStatements } from '@/db/repositories/loan-writes-repository';
import { entrySeed, testEntry, testLoan } from '@/db/testing';
import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  type EntryId,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { account, fakeToday, keepButton, openCountedApp, row, words } from './helpers/counted-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(fakeToday);
afterEach(() => {
  vi.useRealTimers();
});

/** $50,000.00 borrowed into Chequing on 1 Dec, $500.00 paid on the 5th, counted $4,500.00 on the 10th. */
const SEED = [
  account('chq', 'Chequing'),
  ...createLoanStatements(
    testLoan({
      id: 'l1' as LoanId,
      name: 'Car loan',
      direction: 'borrowed',
      principal: 5000000 as MinorUnits,
      startMode: 'account',
      accountId: 'chq' as AccountId,
      countedCategoryId: 'cat-groceries' as CategoryId,
    }),
    '2026-12-01' as CivilDate,
    () => 'start' as EntryId,
    utcMillis(1),
  ),
  ...entrySeed([
    testEntry({
      id: 'pay-1' as EntryId,
      kind: 'loan-payment',
      loanId: 'l1',
      direction: 'outflow',
      accountId: 'chq' as AccountId,
      categoryId: 'cat-groceries' as CategoryId,
      amount: 50000 as MinorUnits,
      occurredOn: '2026-12-05' as CivilDate,
    }),
  ]),
  ...row('chq-fix', 'chq', -4500000, '2026-12-10', true),
];

/** The count is remembered, then the amount is corrected to 5,000 in Edit loan. */
async function corrected() {
  const app = await openCountedApp('/accounts/chq', SEED);
  await app.go('/plan/loans/l1/edit');
  const editor = within(await screen.findByRole('dialog', { name: 'Edit loan' }));
  await editor.findByDisplayValue('Car loan');
  await app.settle();
  const field = editor.getByLabelText('Loan amount');
  await app.user.clear(field);
  await app.user.type(field, '5000');
  await app.user.click(editor.getByRole('button', { name: /^Save$/ }));
  await app.settle();
  await app.strip(words('Chequing', '$4,500.00 CAD', '\u2212\u2060$40,500.00 CAD', 'Dec 10, 2026'));
  return app;
}

/** Chequing (opening 0) and what is left of the Loan, from the stored rows. */
async function figures(app: Awaited<ReturnType<typeof corrected>>) {
  const [chequing] = await app.query<{ balance: number }>(
    `SELECT SUM(CASE direction WHEN 'inflow' THEN amount ELSE -amount END) AS balance
     FROM entries WHERE account_id = 'chq' AND status = 'posted'`,
  );
  const [loan] = await app.query<{ remaining: number }>(
    `SELECT principal - (SELECT SUM(amount) FROM entries
       WHERE loan_id = 'l1' AND kind = 'loan-payment') AS remaining FROM loans WHERE id = 'l1'`,
  );
  return { chequing: chequing?.balance, left: loan?.remaining };
}

async function shows(app: Awaited<ReturnType<typeof corrected>>, balance: string) {
  await app.go('/accounts/chq');
  expect(await screen.findByText(balance, { selector: 'span.text-4xl' })).toBeVisible();
  await app.go('/plan/loans/l1');
  expect(await screen.findByRole('button', { name: /Balance Left/ })).toHaveTextContent(
    '$4,500.00 CAD',
  );
}

it('"Keep balance" ends at 4,500, with 4,500 left on the Loan', async () => {
  const app = await corrected();
  await app.user.click(keepButton());
  await app.noStrip();
  expect(await figures(app)).toEqual({ chequing: 450000, left: 450000 });
  await shows(app, '$4,500.00 CAD');
}, 60_000);

it('"Use new balance" ends at -40,500, with 4,500 left on the Loan', async () => {
  const app = await corrected();
  await app.user.click(screen.getByRole('button', { name: 'Use new balance' }));
  await app.noStrip();
  expect(await figures(app)).toEqual({ chequing: -4050000, left: 450000 });
  await shows(app, '\u2212\u2060$40,500.00 CAD');
}, 60_000);
