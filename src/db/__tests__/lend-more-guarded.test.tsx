/** Lend more and Borrow more are written once, and only on the Loan they were pressed on (#663). */
import {
  type CategoryId,
  type EntryId,
  type Loan,
  type LoanDirection,
  type LoanId,
  type MoneySide,
  paymentSide,
  utcMillis,
} from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { useDeleteEntry } from '../hooks/use-delete-writes';
import { useLendMore } from '../hooks/use-forgive-respread';
import type { LatePayment } from '../hooks/use-loan-actions';
import { useDeleteLoan } from '../hooks/use-loan-delete';
import { useSaveLoan } from '../hooks/use-save-loan';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import type { Database } from '../startup/start-database';
import { loanRow, testLoan } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { setUp, TODAY } from './installment-race-setup';
import { date } from './loan-action-setup';

const FLEX = 'loan-flex' as LoanId;
const MORE = 30000;
const START = date('2026-12-01');

const flexible = (direction: LoanDirection) =>
  testLoan({ id: FLEX, direction, countedCategoryId: 'old' as CategoryId });

/** `seen`: the currency and side of the Loan on the screen. */
function hooksOf(database: Database, seen: MoneySide) {
  const late: LatePayment[] = [];
  const { result } = renderHook(
    () => ({
      more: useLendMore((said) => late.push(said)),
      remove: useDeleteEntry(),
      loan: useDeleteLoan(),
      edit: useSaveLoan(),
    }),
    { wrapper: wrapperFor(database) },
  );
  return {
    /** What a kept one came to; `done` is said to nobody. */
    late: () => late.map((one) => (one.kind === 'refused' ? one.reason : one.kind)),
    press: (amount = MORE) =>
      result.current.more.mutateAsync({ loanId: FLEX, seen, amount, date: TODAY, accountId: null }),
    remove: (entry: NonNullable<Awaited<ReturnType<typeof getEntry>>>) =>
      result.current.remove.mutateAsync({ entry, categoryName: null }),
    deleteLoan: () => result.current.loan.mutateAsync({ loanId: FLEX }),
    edit: (loan: Loan) => result.current.edit.mutateAsync({ loan, startOn: START }),
  };
}

async function start(direction: LoanDirection = 'lent') {
  const setup = await setUp();
  const { db, database } = setup;
  let n = 0;
  await db.transaction(
    createLoanStatements(
      flexible(direction),
      START,
      () => `f${String((n += 1))}` as EntryId,
      utcMillis(1),
    ),
  );
  const rows = () =>
    db.query<{ id: EntryId; amount: number; direction: string }>(
      `SELECT id, amount, direction FROM entries
       WHERE loan_id = ? AND kind = 'loan-principal' AND id <> 'f1' ORDER BY amount`,
      [FLEX],
    );
  const loans = async () =>
    db.query<{ direction: string }>('SELECT direction FROM loans WHERE id = ?', [FLEX]);
  const flush = () => act(() => database.tracker.flush());
  const unsaved = () => database.tracker.getState().unsavedCount;
  return {
    ...setup,
    hooks: hooksOf(database, paymentSide(flexible(direction))),
    rows,
    loans,
    flush,
    unsaved,
  };
}
type Started = Awaited<ReturnType<typeof start>>;

/** Working storage, one tab: `second` is planned while the write of `first` is still on its way. */
async function sameMoment(
  s: Started,
  first: () => Promise<unknown>,
  second: () => Promise<unknown>,
) {
  const held: (() => void)[] = [];
  s.disk.held = held;
  let ends: PromiseSettledResult<unknown>[] = [];
  await act(async () => {
    const one = first();
    await waitFor(() => {
      expect(held).toHaveLength(1);
    });
    const two = second();
    await waitFor(() => {
      expect(s.database.tracker.getState().unsavedCount).toBe(2);
    });
    s.disk.held = null;
    held[0]?.();
    ends = await Promise.allSettled([one, two]);
  });
  return ends;
}

const kept = (press: () => Promise<unknown>) =>
  act(() => expect(press()).rejects.toThrow('Not saved yet'));

async function loseAnswer({ db, hooks }: Started) {
  const works = db.transaction.bind(db);
  let first: readonly Statement[] | null = null;
  let tries = 0;
  db.transaction = async (statements) => {
    first ??= statements;
    if (statements === first) tries += 1;
    await works(statements);
    if (statements === first && tries === 1) throw new Error('answer lost');
  };
  await kept(() => hooks.press());
}

const borrowed = flexible('borrowed');

describe('Loan edited (lent becomes borrowed) before the Lend more is written', () => {
  it('working storage, one after the other: no row, and it is told', async () => {
    const s = await start();
    await act(() => s.hooks.edit(borrowed));
    const said = await act(() => s.hooks.press());
    expect(said).toEqual({ kind: 'refused', reason: 'not-recorded' });
    expect(await s.loans()).toEqual([{ direction: 'borrowed' }]);
    expect(await s.rows()).toEqual([]);
  });

  it.each([
    ['lent', 'borrowed'],
    ['borrowed', 'lent'],
  ] as const)('both wait, edit first: no %s row on a %s Loan, and it is told', async (was, is) => {
    const s = await start(was);
    s.disk.failing = true;
    await kept(() => s.hooks.edit(flexible(is)));
    await kept(() => s.hooks.press());
    s.disk.failing = false;
    await s.flush();
    expect(await s.loans()).toEqual([{ direction: is }]);
    expect(await s.rows()).toEqual([]);
    expect(s.hooks.late()).toEqual(['not-recorded']);
    expect(s.unsaved()).toBe(0);
  });

  it('working storage, the two in the same moment', async () => {
    const s = await start();
    const ends = await sameMoment(
      s,
      () => s.hooks.edit(borrowed),
      () => s.hooks.press(),
    );
    expect(ends).toMatchObject([
      { status: 'fulfilled' },
      { status: 'fulfilled', value: { kind: 'refused', reason: 'not-recorded' } },
    ]);
    expect(await s.rows()).toEqual([]);
  });
});

describe('Loan deleted before the Lend more is written', () => {
  it('control: working storage, one after the other: refused, no row', async () => {
    const s = await start();
    await act(() => s.hooks.deleteLoan());
    const said = await act(() => s.hooks.press());
    expect(said).toEqual({ kind: 'refused', reason: 'gone' });
    expect(await s.rows()).toEqual([]);
  });

  it('both wait, delete first: no row without its Loan, and it is told', async () => {
    const s = await start();
    s.disk.failing = true;
    await kept(() => s.hooks.deleteLoan());
    await kept(() => s.hooks.press());
    s.disk.failing = false;
    await s.flush();
    expect(await s.loans()).toEqual([]);
    expect(await s.rows()).toEqual([]);
    expect(s.hooks.late()).toEqual(['gone']);
  });
});

describe('the Loan changed in another way while the Lend more waits', () => {
  const set = (what: string): Statement => ({
    sql: `UPDATE loans SET ${what}, updated_at = updated_at + 1 WHERE id = ?`,
    params: [FLEX],
  });
  const payment = createEntryStatement(
    loanRow('paid', FLEX, 'loan-payment', 10000, { direction: 'inflow', occurredOn: TODAY }),
  );

  it.each([
    ['a payment', payment, [MORE], ['done']],
    ['a new name', set("name = 'Loan to Kim'"), [MORE], ['done']],
    ['archived', set('is_archived = 1'), [], ['archived']],
    [
      'not Flexible any more',
      set("plan_kind = 'installments', installment_count = 2, first_due_date = '2027-02-01'"),
      [],
      ['not-flexible'],
    ],
    ['another currency', set("currency = 'EUR'"), [], ['not-recorded']],
  ])('%s', async (_what, change, amounts, late) => {
    const s = await start();
    s.disk.failing = true;
    await kept(() => s.hooks.press());
    s.disk.failing = false;
    await s.db.transaction([change]);
    await s.flush();
    await s.flush();
    expect((await s.rows()).map((row) => row.amount)).toEqual(amounts);
    expect(s.hooks.late()).toEqual(late);
    expect(s.unsaved()).toBe(0);
  });

  it('several of them on one Loan are all stored, once each', async () => {
    const s = await start();
    // More than five: each holds back the others, and must not use up their plans.
    const amounts = [1000, 2000, 3000, 4000, 5000, 6000, 7000];
    s.disk.failing = true;
    for (const amount of amounts) await kept(() => s.hooks.press(amount));
    s.disk.failing = false;
    await s.flush();
    await s.flush();
    expect((await s.rows()).map((row) => row.amount)).toEqual(amounts);
    expect(s.hooks.late()).toEqual(amounts.map(() => 'done'));
    expect(s.unsaved()).toBe(0);
  });

  it('two in the same moment on working storage are both stored', async () => {
    const s = await start();
    await sameMoment(
      s,
      () => s.hooks.press(1000),
      () => s.hooks.press(2000),
    );
    expect((await s.rows()).map((row) => row.amount)).toEqual([1000, 2000]);
  });
});

describe('the write lands, its answer is lost, it is sent again', () => {
  it('control: the answer comes: one row, nothing unsaved', async () => {
    const s = await start();
    await act(() => s.hooks.press());
    expect((await s.rows()).map((row) => row.amount)).toEqual([MORE]);
    expect(s.unsaved()).toBe(0);
  });

  it('one row, and "not saved" goes away', async () => {
    const s = await start();
    await loseAnswer(s);
    await s.flush();
    await s.flush();
    expect((await s.rows()).map((row) => row.amount)).toEqual([MORE]);
    expect(s.unsaved()).toBe(0);
  });

  it('the row deleted meanwhile stays deleted', async () => {
    const s = await start();
    await loseAnswer(s);
    const [row] = await s.rows();
    const entry = row === undefined ? null : await getEntry(s.db, row.id);
    if (entry === null) throw new Error('not written');
    await act(() => s.hooks.remove(entry));
    await s.flush();
    expect(await s.rows()).toEqual([]);
  });
});
