import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openImport } from './helpers/import-twice';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const BANK = [
  'Date,Description,Amount,Category,Account,Memo,Other',
  '2026-12-01,Rent,-900.00,Zebra,Checking,first memo,second memo',
];
const NOTHING_TO_SAVE = 'There are no entries to save from this file.';
const ONE_MORE = 'Choose skip or save for 1 more row.';

type App = Awaited<ReturnType<typeof openImport>>;

const account = () => screen.getByRole('combobox', { name: 'Account mapping for Checking' });
const kind = (name: 'expense' | 'income') =>
  within(screen.getByRole('group', { name: 'Category kind for Zebra' })).getByRole('button', {
    name,
  });
const skip = () => screen.getByRole('button', { name: 'Skip' });

/** The import page, beside an Account that the app does not pick by itself for "Checking". */
async function openWithJoint() {
  const app = await openImport();
  await screen.findByLabelText('Choose CSV file');
  await app.meanwhile([
    accountStatement(testAccount({ id: 'acc-joint' as AccountId, name: 'Joint Household' })),
  ]);
  await app.lookAgain();
  return app;
}

/** Picks the bank file, then "Joint Household" and the other Category kind. */
async function choose(app: App) {
  await app.pick(BANK);
  await waitFor(() => {
    expect(account()).toHaveTextContent('Create new Account: Checking');
  });
  await app.user.click(account());
  await app.user.click(await screen.findByRole('option', { name: /Joint Household/ }));
  expect(kind('expense')).toHaveAttribute('aria-pressed', 'true');
  await app.user.click(kind('income'));
}

async function back(app: App) {
  await app.user.click(await app.button('Back to column mapping'));
  await screen.findByRole('heading', { name: 'Map Bank Columns' });
}
async function onward(app: App) {
  await app.user.click(screen.getByRole('button', { name: 'Continue to Import Check' }));
  await screen.findByRole('heading', { name: 'Import Check' });
}
async function column(app: App, field: string | RegExp, option: string) {
  await app.user.click(screen.getByRole('combobox', { name: field }));
  await app.user.click(await screen.findByRole('option', { name: option }));
}
const stored = (app: App) =>
  app.query(
    `SELECT e.title, a.name AS account, c.kind FROM entries e
      JOIN accounts a ON a.id = e.account_id JOIN categories c ON c.id = e.category_id
      ORDER BY e.title`,
  );

it('keeps the chosen Account and Category kind over Back and Continue (#700)', async () => {
  const app = await openWithJoint();
  await choose(app);
  const expectKept = async () => {
    await waitFor(() => {
      expect(account()).toHaveTextContent('Joint Household');
    });
    expect(kind('income')).toHaveAttribute('aria-pressed', 'true');
  };

  await back(app);
  await onward(app);
  await expectKept();

  await back(app);
  await column(app, /^Note/, 'Other');
  await onward(app);
  await expectKept();

  await app.confirm();
  await app.done(1);
  expect(await stored(app)).toEqual([
    { title: 'Rent', account: 'Joint Household', kind: 'income' },
  ]);
  expect(await app.query('SELECT note FROM entries')).toEqual([{ note: 'second memo' }]);
}, 30_000);

it('offers a new Account when the chosen one is deleted before Continue (#700)', async () => {
  const app = await openWithJoint();
  await choose(app);
  await back(app);
  await app.meanwhile([
    {
      sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
        VALUES ('m-joint', 'accounts', 'acc-joint', 0, 0, 0)`,
    },
    { sql: "DELETE FROM accounts WHERE id = 'acc-joint'" },
  ]);
  await app.lookAgain();
  await onward(app);

  await waitFor(() => {
    expect(account()).toHaveTextContent('Create new Account: Checking');
  });
  await app.confirm();
  await app.done(1);
  expect(await stored(app)).toEqual([{ title: 'Rent', account: 'Checking', kind: 'income' }]);
}, 30_000);

it('carries no choice over to another file (#700)', async () => {
  const app = await openWithJoint();
  await choose(app);
  await back(app);
  await onward(app);

  await app.user.click(await app.button('Choose another file'));
  await app.pick(BANK, 'again.csv');

  await waitFor(() => {
    expect(account()).toHaveTextContent('Create new Account: Checking');
  });
  expect(kind('expense')).toHaveAttribute('aria-pressed', 'true');
}, 30_000);

const REPEATED = '2026-01-10,Rent,-900.00,-900.00';
const NEW_ROW = '2026-02-05,Groceries,-30.00,-31.00';

/** Rent is saved, and a second file that holds it again is on Import Check. */
async function openDuplicate(rows: readonly string[]) {
  const app = await openImport();
  await app.pick(['Date,Description,Amount', '2026-01-10,Rent,-900.00']);
  await app.confirm();
  await app.done(1);
  await app.user.click(await app.button('Import another file'));
  await app.pick(['Date,Description,Amount,Charged', ...rows], 'second.csv');
  await screen.findByRole('heading', { name: 'Possible duplicates' });
  return app;
}

it('keeps "Skip" over an unchanged mapping and asks again after another Amount column (#700)', async () => {
  const app = await openDuplicate([REPEATED, NEW_ROW]);
  await app.user.click(skip());
  expect(skip()).toHaveAttribute('aria-pressed', 'true');

  await back(app);
  await onward(app);

  await screen.findByRole('heading', { name: 'Possible duplicates' });
  await waitFor(() => {
    expect(app.confirmButton()).toBeEnabled();
  });
  expect(skip()).toHaveAttribute('aria-pressed', 'true');

  await back(app);
  await column(app, 'Amount', 'Charged');
  await onward(app);

  await screen.findByRole('heading', { name: 'Possible duplicates' });
  await waitFor(() => {
    expect(app.confirmButton()).toHaveAccessibleDescription(ONE_MORE);
  });
  expect(app.confirmButton()).toBeDisabled();
  expect(skip()).toHaveAttribute('aria-pressed', 'false');
}, 30_000);

it('says there is nothing to save for a file of rows that cannot be read (#700)', async () => {
  const app = await openImport();
  await app.pick([
    'id,account,amount,currency,date,kind,direction,status,title',
    'x1,Cash,abc,CAD,2026-12-01,standard,outflow,posted,Broken',
  ]);

  await waitFor(() => {
    expect(app.confirmButton()).toHaveAccessibleDescription(NOTHING_TO_SAVE);
  });
  expect(screen.getByText(NOTHING_TO_SAVE)).toBeVisible();
  expect(app.confirmButton()).toBeDisabled();
}, 30_000);

it('asks only for the choice first, and says there is nothing to save after "Skip" (#700)', async () => {
  const app = await openDuplicate([REPEATED]);
  await waitFor(() => {
    expect(app.confirmButton()).toHaveAccessibleDescription(ONE_MORE);
  });
  expect(screen.getByText(ONE_MORE)).toBeVisible();
  expect(screen.queryByText(NOTHING_TO_SAVE)).not.toBeInTheDocument();
  expect(app.confirmButton()).toBeDisabled();

  await app.user.click(skip());

  await waitFor(() => {
    expect(app.confirmButton()).toHaveAccessibleDescription(NOTHING_TO_SAVE);
  });
  expect(screen.getByText(NOTHING_TO_SAVE)).toBeVisible();
  expect(screen.queryByText(ONE_MORE)).not.toBeInTheDocument();
  expect(app.confirmButton()).toBeDisabled();
}, 30_000);
