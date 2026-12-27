/** An Entry is linked to a Goal only in the Goal's currency, however the form opens (#700). */
import { entrySeed, loanStatement, testEntry, testLoan } from '@/db/testing';
import type { AccountId, CategoryId, CurrencyCode, EntryId, MinorUnits } from '@/domain';
import { holdEntryAmount } from '@/shared/lib/entry-amount';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';

import {
  ADD,
  CHIP,
  open,
  REMOVED,
  seed,
  start,
  startGoalClock,
  stopGoalApp,
} from './helpers/goal-currency-app';

const ROWS = 'SELECT account_id AS a, currency AS c, goal_id AS g FROM entries ORDER BY account_id';

beforeEach(startGoalClock);
afterEach(stopGoalApp);

it('shows the amount in the Goal currency before an Account is picked', async () => {
  const { dialog } = await open();
  expect(within(dialog).getByText('EUR')).toBeVisible();
  expect(within(dialog).queryByText('CAD')).toBeNull();
});

it('drops the link, with one notice, when two CAD Accounts are picked', async () => {
  const { dialog, pick, save, query } = await open();
  await pick('From', 'Wallet');
  await pick('To', 'Savings');
  expect(within(dialog).queryByText(CHIP)).toBeNull();
  expect(within(dialog).getAllByText(REMOVED)).toHaveLength(1);
  await save();
  expect(await query(ROWS)).toEqual([
    { a: 'cad1', c: 'CAD', g: null },
    { a: 'cad2', c: 'CAD', g: null },
  ]);
});

it('keeps the link on two EUR Accounts', async () => {
  const { dialog, pick, save, query } = await open();
  await pick('From', 'Euro cash');
  await pick('To', 'Euro savings');
  expect(within(dialog).getByText(CHIP)).toBeVisible();
  await save();
  expect(await query(ROWS)).toEqual([
    { a: 'eur1', c: 'EUR', g: 'goal-1' },
    { a: 'eur2', c: 'EUR', g: 'goal-1' },
  ]);
});

const tap = async (
  app: Pick<Awaited<ReturnType<typeof open>>, 'user' | 'dialog' | 'settle'>,
  tab: string,
) => {
  await app.user.click(within(app.dialog).getByRole('tab', { name: tab }));
  await app.settle();
  return screen.findByRole('dialog', { name: 'New entry' });
};

const unpicked = (form: HTMLElement) => {
  // The code beside the Amount field: other lists on the form name every code.
  expect(within(form).getByLabelText('Amount').parentElement).toHaveTextContent(/^EUR/);
  expect(within(form).getByText(CHIP)).toBeVisible();
  expect(within(form).queryByText(REMOVED)).toBeNull();
};

it('keeps the Goal currency through Income, Expense and Transfer, with no Account', async () => {
  const app = await open();
  unpicked(await tap(app, 'Income'));
  unpicked(await tap(app, 'Expense'));
  unpicked(await tap(app, 'Transfer'));
});

it('drops the link, with one notice, on a CAD Account after the switch to Income', async () => {
  const app = await open();
  const income = await tap(app, 'Income');
  await app.user.click(within(income).getByRole('combobox', { name: 'Account' }));
  await app.user.click(await screen.findByRole('option', { name: /^Wallet ·/ }));
  await app.settle();
  expect(within(income).getAllByText(REMOVED)).toHaveLength(1);
  expect(within(income).queryByText(CHIP)).toBeNull();
  await app.user.click(within(income).getByRole('button', { name: 'Side income' }));
  await app.user.type(within(income).getByLabelText('Amount'), '50');
  await app.user.click(within(income).getByRole('button', { name: 'Save' }));
  await app.settle();
  expect(await app.query('SELECT currency AS c, goal_id AS g FROM entries')).toEqual([
    { c: 'CAD', g: null },
  ]);
});

it('goes back to the Main Currency when the Goal is unpicked', async () => {
  const { dialog, user, settle } = await open();
  await user.click(within(dialog).getByRole('combobox', { name: 'Goal' }));
  await user.click(await screen.findByRole('option', { name: 'No goal' }));
  await settle();
  expect(within(dialog).getByText('CAD')).toBeVisible();
  expect(within(dialog).queryByText(REMOVED)).toBeNull();
});

it('brings the link back when the Income form moves to a EUR Account', async () => {
  const { dialog, user, query, settle } = await open();
  await user.click(within(dialog).getByRole('tab', { name: 'Income' }));
  await settle();
  const income = await screen.findByRole('dialog', { name: 'New entry' });
  await user.click(within(income).getByRole('combobox', { name: 'Account' }));
  await user.click(await screen.findByRole('option', { name: /^Euro cash ·/ }));
  await settle();
  expect(within(income).getByText(CHIP)).toBeVisible();
  expect(within(income).queryByText(REMOVED)).toBeNull();
  await user.click(within(income).getByRole('button', { name: 'Side income' }));
  await user.type(within(income).getByLabelText('Amount'), '50');
  await user.click(within(income).getByRole('button', { name: 'Save' }));
  await settle();
  expect(await query('SELECT currency AS c, goal_id AS g FROM entries')).toEqual([
    { c: 'EUR', g: 'goal-1' },
  ]);
});

it('keeps the Goal currency when a EUR Loan is linked before an Account', async () => {
  // The first load of the lazy Loan code takes longer than `settle` waits.
  await import('@/db/hooks/save-linked-entry');
  const loan = testLoan({
    name: 'Euro loan',
    currency: 'EUR' as CurrencyCode,
    countedCategoryId: 'cat-pay' as CategoryId,
  });
  const app = await start([...seed(), loanStatement(loan)]);
  await app.go(ADD);
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  await app.settle();
  const income = await tap({ ...app, dialog }, 'Income');
  await app.user.click(await within(income).findByRole('combobox', { name: 'Loan' }));
  await app.user.click(await screen.findByRole('option', { name: 'Euro loan' }));
  await app.settle();
  // As unpicked(), but a loan row saves no Goal, so no chip says one.
  expect(within(income).getByLabelText('Amount').parentElement).toHaveTextContent(/^EUR/);
  expect(within(income).queryByText(CHIP)).toBeNull();
  expect(within(income).queryByText(REMOVED)).toBeNull();
  await app.user.click(within(income).getByRole('combobox', { name: 'Account' }));
  await app.user.click(await screen.findByRole('option', { name: /^Euro cash ·/ }));
  await app.settle();
  await app.user.type(within(income).getByLabelText('Amount'), '50');
  await app.user.click(within(income).getByRole('button', { name: 'Save' }));
  await app.settle();
  expect(await app.query('SELECT loan_id AS l, currency AS c, goal_id AS g FROM entries')).toEqual([
    { l: 'loan-1', c: 'EUR', g: null },
  ]);
});

it('brings the chip and the Goal back when the Loan is unlinked again before Save', async () => {
  await import('@/db/hooks/save-linked-entry');
  const loan = testLoan({ name: 'Euro loan', currency: 'EUR' as CurrencyCode });
  const app = await start([...seed(), loanStatement(loan)]);
  await app.go(ADD);
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  await app.settle();
  const income = await tap({ ...app, dialog }, 'Income');
  const choose = async (field: string, option: RegExp) => {
    await app.user.click(await within(income).findByRole('combobox', { name: field }));
    await app.user.click(await screen.findByRole('option', { name: option }));
    await app.settle();
  };
  await choose('Loan', /^Euro loan/);
  expect(within(income).queryByText(CHIP)).toBeNull();
  await choose('Loan', /^No loan/);
  expect(within(income).getByText(CHIP)).toBeVisible();
  await choose('Account', /^Euro cash ·/);
  await app.user.click(within(income).getByRole('button', { name: 'Side income' }));
  await app.user.type(within(income).getByLabelText('Amount'), '50');
  await app.user.click(within(income).getByRole('button', { name: 'Save' }));
  await app.settle();
  expect(await app.query('SELECT loan_id AS l, goal_id AS g FROM entries')).toEqual([
    { l: null, g: 'goal-1' },
  ]);
});

it('reads a held amount in the Goal currency', async () => {
  const { dialog } = await open(ADD, { currency: 'JPY' as CurrencyCode }, holdEntryAmount(1000));
  expect(within(dialog).getByText('JPY')).toBeVisible();
  expect(within(dialog).getByLabelText('Amount')).toHaveValue('1000');
});

it('keeps a link stored wrong before when only the title changes', async () => {
  const app = await start([
    ...seed(),
    ...entrySeed([
      testEntry({
        id: 'e1' as EntryId,
        accountId: 'cad1' as AccountId,
        goalId: 'goal-1',
        direction: 'inflow',
        categoryId: 'cat-pay' as CategoryId,
        amount: 5000 as MinorUnits,
      }),
    ]),
  ]);
  await app.go('/entries/e1');
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await app.user.type(await within(dialog).findByLabelText('Title (optional)'), 'Gift');
  expect(within(dialog).queryByText(REMOVED)).toBeNull();
  await app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await app.settle();
  expect(await app.query('SELECT title AS t, goal_id AS g FROM entries')).toEqual([
    { t: 'Gift', g: 'goal-1' },
  ]);
});

it.each([
  ['an Entry', '/entries/new?goal=goal-1'],
  ['a Transfer', ADD],
])('shows the error state when the Goals fail to load: %s', async (_what, path) => {
  const app = await start();
  app.failNext(1000, 'FROM goals WHERE is_archived');
  await app.go(path);
  expect(await screen.findByText('Could not open the entry. Try again.')).toBeVisible();
});
