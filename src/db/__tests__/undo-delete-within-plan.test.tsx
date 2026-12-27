/** Undo of a delete: the payment plan never asks for more than is left on its Loan (#663, L177). */
import { type Entry, type EntryId, type Loan, utcMillis } from '@/domain';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { getLoan } from '../repositories/loans-repository';
import { single, undo } from './delete-trim-setup';
import { INSTALLMENTS, LOAN } from './loan-action-setup';
import { more500, planWith, respread, wait, waitingRows } from './undo-close-setup';
import { type LoanApp, openLoanApp, paid } from './undo-loan-setup';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-19T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

const PLAN: Partial<Loan> = { ...INSTALLMENTS, countedCategoryId: null };
const payment = paid('back', 20000);

const amounts = async (app: LoanApp) => (await waitingRows(app)).map((row) => row.amount);
const left = async (app: LoanApp) => (await getLoan(app.storage, LOAN))?.remaining;
/** A save on the Loan after the delete. */
const touchLoan = (app: LoanApp) =>
  app.storage.transaction([{ sql: 'UPDATE loans SET updated_at = ?', params: [Date.now()] }]);

/** The payment is deleted as the group `g`, then 4 x 250.00 is planned over the whole 1,000.00. */
async function respreadWithout() {
  const app = await openLoanApp([payment], PLAN);
  wait();
  await app.remove(payment);
  await respread(app);
  expect(await amounts(app)).toEqual([25000, 25000, 25000, 25000]);
  wait();
  return app;
}

it('takes the payment that comes back from the last Installment of the new plan', async () => {
  const app = await respreadWithout();
  await app.undo();
  expect(await left(app)).toBe(80000);
  expect(await amounts(app)).toEqual([25000, 25000, 25000, 5000]);
  expect(await app.bin()).toEqual([]);
});

it('plans the trim again when another payment lands before the write', async () => {
  const app = await respreadWithout();
  const works = app.storage.transaction.bind(app.storage);
  app.storage.transaction = async (statements) => {
    app.storage.transaction = works;
    await works([createEntryStatement(paid('new', 10000))]);
    await works(statements);
  };
  await app.undo();
  expect(await left(app)).toBe(70000);
  // The new payment was stored past the app, so its own 100.00 still waits: only 200.00 goes.
  expect(await amounts(app)).toEqual([25000, 25000, 25000, 5000]);
});

it('leaves the plan as it was, stamps too, when nothing changed since the delete', async () => {
  const app = await openLoanApp([payment], PLAN);
  await respread(app);
  const before = await waitingRows(app);
  expect(before.reduce((sum, row) => sum + row.amount, 0)).toBe(80000);
  wait();
  await app.remove(payment);
  wait();
  await app.undo();
  expect(await waitingRows(app)).toEqual(before);
});

it('gives the plan back whole with a deleted "lend more" row', async () => {
  const app = await openLoanApp([], PLAN);
  await planWith(more500)(app);
  const groupId = await single(app, more500);
  expect(await amounts(app)).toEqual([37500, 37500, 25000]);
  await undo(app, groupId);
  expect(await left(app)).toBe(150000);
  expect(await amounts(app)).toEqual([37500, 37500, 37500, 37500]);
});

it('writes nothing when an Installment comes back that has nothing left to ask for', async () => {
  const app = await openLoanApp([], PLAN);
  await respread(app);
  const last = (await waitingRows(app)).at(-1);
  if (last === undefined) throw new Error('no plan');
  wait();
  await app.remove(last);
  wait();
  await app.add(paid('new', 25000));
  await touchLoan(app);
  const before = await app.stored();
  await expect(app.undo()).rejects.toMatchObject({ refusal: 'above-limit', items: 1 });
  expect(await app.stored()).toEqual(before);
});

it('takes only its own part from a Loan with two plans', async () => {
  const app = await openLoanApp([payment], PLAN);
  await app.remove(payment);
  await respread(app);
  const older = (await waitingRows(app)).map((row): Entry => ({
    ...row,
    id: `older-${row.id}` as EntryId,
    createdAt: utcMillis(row.createdAt - 1),
  }));
  await app.add(...older);
  wait();
  await app.undo();
  expect(await left(app)).toBe(80000);
  expect((await amounts(app)).reduce((sum, amount) => sum + amount, 0)).toBe(180000);
});
