/** Loan `l1` with only the start entry it was made with, taken back after its amount changed. */
import { createLoanStatements } from '@/db/repositories/loan-writes-repository';
import { bookSeed, entrySeed, testBook, testEntry, testLoan } from '@/db/testing';
import {
  type CategoryId,
  type CivilDate,
  type EntryId,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { screen, within } from '@testing-library/react';
import { expect } from 'vitest';

import { account } from './bin-app';
import { type App, deleteInEntries, openForm, openStored, restoreFromBin } from './loan-start-gone';

/** The statements the app's own create writes: the Loan and its start entry. */
const newLoan = () => [
  account('acc-bank', 'Bank'),
  ...bookSeed([testBook()]),
  ...entrySeed([testEntry({ id: 'other' as EntryId, title: 'Lunch', categoryId: null })]),
  ...createLoanStatements(
    testLoan({
      id: 'l1' as LoanId,
      name: 'Car loan',
      direction: 'borrowed',
      principal: 115000 as MinorUnits,
      bookId: testBook().id,
      countedCategoryId: 'cat-transport' as CategoryId,
    }),
    '2026-01-10' as CivilDate,
    () => 'start' as EntryId,
    utcMillis(Date.parse('2026-01-10T15:00:00Z')),
  ),
];

/** The start entry and Lunch in one delete: "Restore all" is offered for such a group. */
async function deleteBoth(app: App) {
  for (const name of ['Car loan', 'Lunch']) {
    await app.user.click(await screen.findByRole('checkbox', { name: 'Select ' + name }));
  }
  await app.user.click(await screen.findByRole('button', { name: 'Delete' }));
  await app.settle();
}

export async function withoutStart(together = false) {
  const app = await openStored('/entries', newLoan());
  if (together) await deleteBoth(app);
  else await deleteInEntries(app, 'start');
  return app;
}

/** 1,300.00 typed in Edit loan and saved, while no Principal entry is left. */
export async function newAmount(app: App) {
  const form = await openForm(app);
  await form.type('Loan amount', '1300');
  await form.save();
  const stored = await app.query(`SELECT principal FROM loans WHERE id = 'l1'`);
  expect(stored).toEqual([{ principal: 130000 }]);
}

export type Way = 'Restore' | 'Restore all' | 'Undo';

async function takeBack(app: App, way: Way) {
  if (way === 'Restore') return restoreFromBin(app, '1,150.00');
  if (way === 'Restore all') {
    await app.go('/settings/recently-deleted');
    await app.user.click(await screen.findByRole('button', { name: 'Restore all' }));
  } else {
    await app.user.click(screen.getByRole('button', { name: 'Undo' }));
  }
  await app.settle();
}

/** Start entry deleted, 1,300.00 saved, and the entry back by `way`. */
export async function backAfterNewAmount(way: Way) {
  const app = await withoutStart(way === 'Restore all');
  await newAmount(app);
  await takeBack(app, way);
  expect(await app.query('SELECT item_id FROM recently_deleted')).toEqual([]);
  return app;
}

export async function borrowMore(app: App, amount: string) {
  await app.go('/plan/loans/l1');
  await app.user.click(await screen.findByRole('button', { name: 'Borrow more' }));
  const dialog = await screen.findByRole('dialog', { name: 'Borrow more' });
  await app.user.type(await within(dialog).findByLabelText('Amount'), amount);
  await app.user.click(within(dialog).getByRole('button', { name: 'Borrow more' }));
  await app.settle();
}

/** The Loan's amount and name with its Principal rows as `[title, amount, date]`. */
export async function written(app: App) {
  const [loan] = await app.query<{ principal: number; name: string }>(
    `SELECT principal, name FROM loans WHERE id = 'l1'`,
  );
  const rows = await app.query<{ title: string; amount: number; occurred_on: string }>(
    `SELECT title, amount, occurred_on FROM entries
     WHERE loan_id = 'l1' AND kind = 'loan-principal' ORDER BY occurred_on`,
  );
  return {
    principal: loan?.principal,
    name: loan?.name,
    rows: rows.map((r) => [r.title, r.amount, r.occurred_on]),
  };
}
