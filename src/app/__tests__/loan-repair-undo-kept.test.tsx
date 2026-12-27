/** A Loan deleted while a change of its waiting rows is kept (#700). */
import { categorySeed, entrySeed, loanStatement, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { CAD, STORED } from '@/domain/loans/__tests__/loan-fault-fixtures';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { installmentLoanSeed, makeUneven } from './helpers/installment-seed';
import { openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
type App = Awaited<ReturnType<typeof openKeptApp>>;
interface Row {
  id: string;
  amount: number;
  status: string;
}

let opened: App | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const REPAID = testCategory({ id: 'repaid' as CategoryId, name: 'Loan payments', kind: 'income' });
const { loan, rows } = STORED.doubledRespread;

/** A doubled Loan with no payment. */
async function openDoubled() {
  const app = await openKeptApp(`/plan/loans/${loan.id}`, [
    ...categorySeed([REPAID]),
    loanStatement({ ...loan, currency: CAD, countedCategoryId: REPAID.id }),
    ...entrySeed([...rows]),
  ]);
  opened = app;
  await screen.findByRole('button', { name: 'Remove the other Installments' });
  await app.settle();
  return app;
}

const brief = ({ id, amount, status }: Row): Row => ({ id, amount, status });
const byId = (a: Row, b: Row) => a.id.localeCompare(b.id);

/** Every stored Entry. */
const stored = async (app: App) =>
  (await app.query<Row & Record<string, string | number>>('SELECT * FROM entries'))
    .map(brief)
    .sort(byId);

/** Each Recently Deleted item: its type and its rows. */
const binned = async (app: App) =>
  (
    await app.query<{ item_type: string; rows_json: string }>(
      'SELECT item_type, rows_json FROM recently_deleted',
    )
  ).map((item) => ({
    type: item.item_type,
    rows: (JSON.parse(item.rows_json) as { rows: Row[] }).rows.map(brief).sort(byId),
  }));

/** Presses Delete while storage refuses, so it is kept too; then storage works again. */
async function deleteKept(app: App) {
  const [remove] = screen.getAllByRole('button', { name: 'Delete' });
  if (remove === undefined) throw new Error('No Delete button');
  await app.user.click(remove);
  await app.settle();
  expect(app.unsaved()).toBe(2);
  await app.mend();
  await app.settle();
  expect(app.unsaved()).toBe(0);
}

/** The one item of Recently Deleted is restored; what is stored then. */
async function restore(app: App) {
  await app.go('/settings/recently-deleted');
  await app.user.click(await screen.findByRole('button', { name: 'Restore' }));
  await app.settle();
  expect(await binned(app)).toEqual([]);
  expect(await app.query('SELECT id FROM loans')).toHaveLength(1);
  return stored(app);
}

it('a Delete of the Loan while the repair Undo is kept leaves no Installment behind', async () => {
  const app = await openDoubled();
  const before = await stored(app);
  expect(before).toHaveLength(9);
  await app.user.click(screen.getByRole('button', { name: 'Remove the other Installments' }));
  await app.settle();
  const undo = await screen.findByRole('button', { name: 'Undo' });
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  expect(app.unsaved()).toBe(1);

  await deleteKept(app);

  expect(await stored(app)).toEqual([]);
  expect(await app.query('SELECT id FROM loans')).toEqual([]);
  expect(await binned(app)).toEqual([{ type: 'loan', rows: before }]);
  expect(await restore(app)).toEqual(before);
});

it('a Delete of the Loan while a Respread is kept takes the new Installments', async () => {
  const app = await openKeptApp('/plan/loans/l1', [...installmentLoanSeed(), makeUneven()]);
  opened = app;
  const respread = await screen.findByRole('button', { name: 'Respread' });
  await app.settle();
  app.refuse();
  await app.user.click(respread);
  await app.settle();
  expect(app.unsaved()).toBe(1);

  await deleteKept(app);

  expect(await stored(app)).toEqual([]);
  const items = await binned(app);
  expect(items.map((item) => item.type)).toEqual(['loan']);
  const kept = items[0]?.rows ?? [];
  expect(kept.map((row) => [row.status, row.amount]).sort()).toEqual([
    ['posted', 100000],
    ['scheduled', 25000],
    ['scheduled', 25000],
    ['scheduled', 25000],
    ['scheduled', 25000],
  ]);
  expect(await restore(app)).toEqual(kept);
});
