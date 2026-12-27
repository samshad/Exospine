/** #702: the setup that happens most: a starting balance from today, then older months from the bank. */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { fakeToday, keepButton, openCountedApp, words } from './helpers/counted-app';

beforeEach(fakeToday);
afterEach(() => {
  vi.useRealTimers();
});

const BANK = [
  'Date,Description,Amount,Direction,Category,Account',
  '10/15/2026,Rent,100.00,Debit,Dining,Chequing',
  '11/15/2026,Hydro,200.00,Debit,Dining,Chequing',
  '12/15/2026,Phone,50.00,Debit,Dining,Chequing',
].join('\n');

it('a starting balance, then three older months: one strip, one row, the list and the year', async () => {
  const app = await openCountedApp('/accounts', [], 0);
  await app.user.click(await screen.findByRole('link', { name: 'Add Account' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Add account' }));
  await app.user.type(dialog.getByLabelText('Name'), 'Chequing');
  await app.user.type(dialog.getByLabelText('Current balance (optional)'), '1000');
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await screen.findByRole('heading', { name: 'Chequing' });
  await app.settle();
  const [made] = await app.query<{ id: string }>("SELECT id FROM accounts WHERE name = 'Chequing'");

  await app.go('/settings/data-backup/import');
  await app.user.upload(
    await screen.findByLabelText('Choose CSV file'),
    new File([BANK], 'bank.csv', { type: 'text/csv' }),
  );
  await app.user.click(await screen.findByRole('button', { name: 'Continue to Import Check' }));
  await app.user.click(await screen.findByRole('button', { name: 'Confirm Import' }));
  await screen.findByRole('heading', { name: 'Import Complete' });

  await app.strip(words('Chequing', '$1,000.00 CAD', '$650.00 CAD', 'Dec 26, 2026'));
  await app.user.click(keepButton());
  expect(await screen.findByText('Balance corrected — $1,000.00 CAD')).toBeInTheDocument();
  await app.noStrip();
  // The starting balance and the one row that keeps it, both dated today.
  expect(await app.written()).toEqual([
    { account_id: made?.id, amount: 100000, direction: 'inflow', occurred_on: '2026-12-26' },
    { account_id: made?.id, amount: 35000, direction: 'inflow', occurred_on: '2026-12-26' },
  ]);

  await app.go(`/accounts/${made?.id ?? ''}`);
  expect(await screen.findByText('$1,000.00 CAD', { selector: 'span.text-4xl' })).toBeVisible();
  await app.go(`/reports/account-year?account=${made?.id ?? ''}&year=2026`);
  await screen.findByRole('table');
  // The older months start from zero: the starting balance is a correction dated today.
  const closing = screen.getAllByRole('row').map((each) => each.textContent);
  expect(closing.slice(-3)).toEqual([
    'Octoberfirst activity in October\u2212\u2060$100.00 CAD\u2212\u2060$100.00 CAD',
    'November\u25bc Lowest\u2212\u2060$300.00 CAD\u2212\u2060$200.00 CAD',
    'December\u25b2 Highest$1,000.00 CAD+\u2060$1,300.00 CAD',
  ]);
});
