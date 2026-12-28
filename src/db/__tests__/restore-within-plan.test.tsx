/** A Restore never makes more wait on a payment plan than is left on its Loan (#663, L110). */
import {
  type AccountId,
  type BudgetId,
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
  type Loan,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { listCategories } from '../repositories/categories-repository';
import {
  deleteCategoryStatements,
  getCategoryDeleteTarget,
  getCategoryUsage,
} from '../repositories/category-delete-repository';
import { getLoan } from '../repositories/loans-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { loanRow } from '../testing/loan-fixture';
import { INSTALLMENTS, LOAN } from './loan-action-setup';
import { respread, wait, waitingRows } from './undo-close-setup';
import { lent, type LoanApp, openLoanApp, paid } from './undo-loan-setup';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-19T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

const PLAN = { ...INSTALLMENTS, countedCategoryId: null };
const REFUSED = { kind: 'refused', check: { kind: 'loan-refused', reason: 'above-limit' } };

/** `rows` are deleted as the group `g`, then 4 x 250.00 is planned over the whole 1,000.00. */
async function plannedWithout(rows: readonly Entry[], loan: Partial<Loan> = {}) {
  const app = await openLoanApp(rows, { ...PLAN, ...loan });
  wait();
  await app.remove(...rows);
  await respread(app);
  expect(await amounts(app)).toEqual([25000, 25000, 25000, 25000]);
  wait();
  return app;
}

const amounts = async (app: LoanApp) => (await waitingRows(app)).map((row) => row.amount);
const left = async (app: LoanApp) => (await getLoan(app.storage, LOAN))?.remaining;

/** Every live row is newer than each Delete Marker of its own. */
const expectNewerThanMarkers = async (app: LoanApp) => {
  expect(
    await app.storage.query(
      `SELECT e.id FROM entries e JOIN delete_markers m
        ON m.row_id = e.id AND m.table_name = 'entries' WHERE m.deleted_at >= e.updated_at`,
    ),
  ).toEqual([]);
};

describe('a deleted row comes back beside a plan over all that is left', () => {
  it.each<[string, Entry, Partial<Loan>]>([
    ['a payment', paid('back', 20000), {}],
    ['a forgiveness', loanRow('back', LOAN, 'loan-forgiveness', 20000), {}],
  ])('takes %s from the last Installment', async (_, row, loan) => {
    const app = await plannedWithout([row], loan);
    expect(await app.restoreOne('back')).toEqual({ kind: 'restored' });
    expect(await left(app)).toBe(80000);
    expect(await amounts(app)).toEqual([25000, 25000, 25000, 5000]);
    expect(await app.bin()).toEqual([]);
    await expectNewerThanMarkers(app);
  });

  it('takes it from the last Installment of a borrowed Loan', async () => {
    const row = paid('back', 20000, { direction: 'outflow' });
    const app = await plannedWithout([row], { direction: 'borrowed' });
    expect(await app.restoreOne('back')).toEqual({ kind: 'restored' });
    expect(await amounts(app)).toEqual([25000, 25000, 25000, 5000]);
  });

  it('takes it too when the Account is picked', async () => {
    const closed = testAccount({ id: 'old' as AccountId, name: 'Old', isClosed: true });
    const app = await openLoanApp([], PLAN);
    await app.storage.transaction([accountStatement(closed)]);
    const row = paid('back', 20000, { accountId: closed.id });
    await app.add(row);
    await app.remove(row);
    await respread(app);
    const itemId = await app.binItem('back');
    const picked = { itemId, targetAccountId: DEFAULT_ACCOUNT_ID };
    expect(await act(() => app.hooks.current.restoreItem.mutateAsync(picked))).toEqual({
      kind: 'restored',
    });
    expect(await amounts(app)).toEqual([25000, 25000, 25000, 5000]);
  });

  it('takes two payments of one "Restore all", a whole Installment too', async () => {
    const app = await plannedWithout([paid('one', 20000), paid('two', 10000)]);
    expect(await app.restoreAll()).toEqual({ restored: 2, kept: 0 });
    expect(await left(app)).toBe(70000);
    expect(await amounts(app)).toEqual([25000, 25000, 20000]);
    await expectNewerThanMarkers(app);
  });

  it('leaves the plan alone, stamps too, for a "lend more" row', async () => {
    const app = await plannedWithout([lent('more', 50000)]);
    const before = await waitingRows(app);
    expect(await app.restoreOne('more')).toEqual({ kind: 'restored' });
    expect(await waitingRows(app)).toEqual(before);
  });
});

describe('the Loan was away too', () => {
  it.each<[string, Entry, number, number[]]>([
    ['its deleted payment', paid('back', 20000), 80000, [25000, 25000, 25000, 5000]],
    ['its "lend more" row', lent('back', 50000), 150000, [25000, 25000, 25000, 25000]],
  ])('brings the Loan and %s back in one press', async (_, row, remaining, plan) => {
    const app = await plannedWithout([row]);
    const gone = await act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));
    expect(gone.kind).toBe('deleted');
    wait();
    expect(await app.restoreBoth('loan', 'back')).toEqual({ kind: 'restored' });
    expect(await left(app)).toBe(remaining);
    expect(await amounts(app)).toEqual(plan);
    expect(await app.bin()).toEqual([]);
    await expectNewerThanMarkers(app);
  });

  it('keeps the plan of a Loan that was archived when its payment was deleted (L110)', async () => {
    const app = await openLoanApp([], PLAN);
    await respread(app);
    const payment = paid('back', 20000);
    await app.add(payment);
    wait();
    await act(() => app.hooks.current.archive.mutateAsync(LOAN));
    wait();
    await app.remove(payment);
    wait();
    const input = { loanId: LOAN, firstOn: '2027-01-10' as CivilDate, withPlan: true };
    await act(() => app.hooks.current.restoreLoan.mutateAsync(input));
    expect(await amounts(app)).toEqual([25000, 25000, 25000, 25000]);
    wait();
    expect(await app.restoreOne('back')).toEqual({ kind: 'restored' });
    expect(await left(app)).toBe(80000);
    expect(await amounts(app)).toEqual([25000, 25000, 25000, 5000]);
    await expectNewerThanMarkers(app);
  });

  it('brings a Budget and the payment of a live Loan back in one press', async () => {
    const budgetId = 'bud' as BudgetId;
    const app = await openLoanApp([], PLAN);
    await app.storage.transaction([budgetStatement(testBudget({ id: budgetId, kind: 'manual' }))]);
    const payment = paid('back', 20000, { manualBudgetId: budgetId });
    await app.add(payment);
    await app.remove(payment);
    await act(() => app.hooks.current.deleteBudget.mutateAsync({ budgetId }));
    await respread(app);
    expect(await app.restoreBoth('budget', 'back')).toEqual({ kind: 'restored' });
    expect(await amounts(app)).toEqual([25000, 25000, 25000, 5000]);
    expect(await app.bin()).toEqual([]);
  });

  it('leaves the plan alone when the payment comes back without its Loan', async () => {
    const { categoryId } = testEntry({});
    const row = paid('back', 20000, { accountId: DEFAULT_ACCOUNT_ID, categoryId });
    const app = await plannedWithout([row]);
    await act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));
    const itemId = await app.binItem('back');
    expect(await act(() => app.hooks.current.withoutLoan.mutateAsync(itemId))).toEqual({
      kind: 'restored',
    });
    expect(await app.restoreOne(LOAN)).toEqual({ kind: 'restored' });
    expect(await amounts(app)).toEqual([25000, 25000, 25000, 25000]);
  });
});

/** The last of 4 Installments is deleted; then a payment of `cents` is stored beside the plan. */
async function lastDeleted(cents: number) {
  const app = await openLoanApp([], PLAN);
  await respread(app);
  const last = (await waitingRows(app)).slice(3);
  wait();
  await app.remove(...last);
  await app.add(paid('late', cents));
  wait();
  return { app, id: last[0]?.id ?? '' };
}

describe('a deleted Installment comes back', () => {
  it('stays in Recently Deleted when nothing is left for it, and nothing is written', async () => {
    const { app, id } = await lastDeleted(25000);
    const before = await app.stored();
    expect(await app.restoreOne(id)).toEqual(REFUSED);
    expect(await app.restoreAll()).toEqual({ restored: 0, kept: 1 });
    expect(await app.stored()).toEqual(before);
  });

  it('comes back with what is left for it', async () => {
    const { app, id } = await lastDeleted(20000);
    expect(await app.restoreOne(id)).toEqual({ kind: 'restored' });
    expect(await amounts(app)).toEqual([25000, 25000, 25000, 5000]);
    await expectNewerThanMarkers(app);
  });
});

/** Two plans of 4 x 250.00 wait for the 1,000.00 lent; `rows` are stored beside them. */
async function twoPlans(...rows: readonly Entry[]) {
  const app = await openLoanApp([], PLAN);
  await respread(app);
  const older = (await waitingRows(app)).map((row, index) => ({
    ...row,
    id: `older-${String(index)}` as EntryId,
    createdAt: utcMillis(row.createdAt - 1),
  }));
  await app.add(...older, ...rows);
  wait();
  return { app, all: await waitingRows(app) };
}

describe('two plans wait already, so their own repair takes what is too much', () => {
  it('leaves every other row as it was, stamps too, for each row that comes back', async () => {
    const { app, all } = await twoPlans();
    expect(all).toHaveLength(8);
    for (const row of all) {
      wait();
      await app.removeAs(`one-${row.id}`, row);
      const others = await waitingRows(app);
      expect(others).toHaveLength(7);
      expect(await app.restoreOne(row.id)).toEqual({ kind: 'restored' });
      const now = await waitingRows(app);
      expect(now.filter(({ id }) => id !== row.id)).toEqual(others);
      expect(now.find(({ id }) => id === row.id)?.amount).toBe(row.amount);
    }
    await expectNewerThanMarkers(app);
  });

  it('takes only its own part for a payment that comes back', async () => {
    const payment = paid('back', 20000);
    const { app } = await twoPlans(payment);
    await app.remove(payment);
    expect(await app.restoreOne('back')).toEqual({ kind: 'restored' });
    expect((await amounts(app)).reduce((sum, amount) => sum + amount, 0)).toBe(180000);
  });

  it('takes only the part of the payment when an Installment comes back with it', async () => {
    const payment = paid('back', 20000);
    const { app, all } = await twoPlans(payment);
    await app.remove(payment, ...all.slice(0, 1));
    expect(await app.restoreAll()).toEqual({ restored: 2, kept: 0 });
    expect((await amounts(app)).reduce((sum, amount) => sum + amount, 0)).toBe(180000);
  });
});

it('plans a kept Restore again when the Loan changed before it was saved', async () => {
  const app = await plannedWithout([paid('back', 20000)]);
  const works = app.storage.transaction.bind(app.storage);
  app.storage.transaction = () => Promise.reject(new Error('disk full'));
  await expect(app.restoreOne('back')).rejects.toThrow('Not saved yet');
  app.storage.transaction = works;
  const [, , , last] = await waitingRows(app);
  await app.storage.transaction([
    { sql: 'DELETE FROM entries WHERE id = ?', params: [last?.id ?? ''] },
  ]);
  await act(() => app.tracker.flush());
  await act(() => app.tracker.finish());
  // 800.00 is left and 750.00 waits: the first plan would have cut an Installment that is gone.
  expect(await left(app)).toBe(80000);
  expect(await amounts(app)).toEqual([25000, 25000, 25000]);
});

const COSTS = 'costs' as CategoryId;
/** An Account Loan whose Installments of 260.00 are 250.00 of the Loan and 10.00 of interest. */
const WITH_INTEREST: Partial<Loan> = {
  ...PLAN,
  startMode: 'account',
  accountId: DEFAULT_ACCOUNT_ID,
  installmentPaymentAmount: 26000 as MinorUnits,
  interestCategoryId: COSTS,
};

async function openWithInterest() {
  const app = await openLoanApp([], WITH_INTEREST);
  await app.storage.transaction(categorySeed([testCategory({ id: COSTS, name: 'Bank costs' })]));
  return app;
}

const stored = (app: LoanApp, where: string) =>
  app.storage.query<{ amount: number; interest: number | null; category: string | null }>(
    `SELECT amount, loan_interest_amount AS interest, category_id AS category FROM entries
     WHERE loan_id = ? AND ${where} ORDER BY occurred_on, created_at`,
    [LOAN],
  );

describe('a row with interest comes back', () => {
  it('trims an Installment to what is left for it, with its new interest (#800)', async () => {
    const app = await openWithInterest();
    await respread(app);
    const last = (await waitingRows(app)).slice(3);
    expect(last[0]).toMatchObject({ amount: 26000, loanInterestAmount: 1000 });
    // Edited by hand to 300.00: only an Installment above the usual 260.00 gets other interest.
    await app.storage.transaction([
      {
        sql: 'UPDATE entries SET amount = 30000, loan_interest_amount = 5000 WHERE id = ?',
        params: [last[0]?.id ?? ''],
      },
    ]);
    const edited = (await waitingRows(app)).slice(3);
    wait();
    await app.remove(...edited);
    await app.add(paid('late', 2000));
    wait();
    expect(await app.restoreOne(last[0]?.id ?? '')).toEqual({ kind: 'restored' });
    expect((await stored(app, "status = 'scheduled'")).at(-1)).toEqual({
      amount: 26000,
      interest: 3000,
      category: COSTS,
    });
  });

  it('gives the Loan its Category again, which could not be deleted meanwhile (#800)', async () => {
    const app = await openWithInterest();
    const payment = paid('back', 26000, {
      loanInterestAmount: 1000 as MinorUnits,
      categoryId: COSTS,
    });
    await app.add(payment);
    wait();
    await app.remove(payment);
    await app.storage.transaction([
      { sql: 'UPDATE loans SET interest_category_id = NULL WHERE id = ?', params: [LOAN] },
    ]);
    const categories = await listCategories(app.storage);
    const costs = categories.find(({ id }) => id === COSTS);
    if (costs === undefined) throw new Error('no Category');
    const target = await getCategoryDeleteTarget(app.storage, costs, categories, []);
    expect(await getCategoryUsage(app.storage, COSTS)).toMatchObject({ deletedItems: 1 });
    // The payment in Recently Deleted still uses it, so the delete writes nothing.
    await app.storage.transaction(
      deleteCategoryStatements(target, utcMillis(Date.now()), 'category'),
    );
    expect((await listCategories(app.storage)).map(({ id }) => id)).toContain(COSTS);
    wait();
    expect(await app.restoreOne('back')).toEqual({ kind: 'restored' });
    expect((await getLoan(app.storage, LOAN))?.loan.interestCategoryId).toBe(COSTS);
    expect(await stored(app, "id = 'back'")).toEqual([
      { amount: 26000, interest: 1000, category: COSTS },
    ]);
  });
});
