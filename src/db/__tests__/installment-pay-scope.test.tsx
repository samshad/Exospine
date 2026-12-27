import {
  type BookId,
  type BookScope,
  type CivilDate,
  type EntryId,
  HOME_BOOK_ID,
  type LoanId,
  planBatchPay,
  RESOLUTION_FIELDS,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import type { InstallmentRun } from '../hooks/installment-run';
import { useResolve } from '../hooks/use-resolution-writes';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { listWaitingEntries } from '../repositories/schedule-queries';
import type { Database } from '../startup/start-database';
import { openBinDatabase } from '../testing/bin-fixture';
import { testLoan } from '../testing/loan-fixture';
import { date, INSTALLMENTS } from './loan-action-setup';

const TODAY = date('2027-02-20');
const SHOP = 'shop' as BookId;
const HOME_LOAN = 'loan-home' as LoanId;
const SHOP_LOAN = 'loan-shop' as LoanId;

/** Two Installments Loans, one in Home and one in the Shop Book: each has 10 Jan and 10 Feb due by `TODAY`. */
async function openTwoBooks(): Promise<Database> {
  const database = await openBinDatabase();
  let n = 0;
  const nextId = () => `s${String((n += 1))}` as EntryId;
  await database.tracker.write('entry:seed-loans', [
    ...createLoanStatements(
      testLoan({ ...INSTALLMENTS, id: HOME_LOAN, bookId: HOME_BOOK_ID }),
      date('2026-12-01'),
      nextId,
      utcMillis(1),
    ),
    ...createLoanStatements(
      testLoan({ ...INSTALLMENTS, id: SHOP_LOAN, bookId: SHOP }),
      date('2026-12-01'),
      nextId,
      utcMillis(1),
    ),
  ]);
  return database;
}

/** Pay all due as the Scheduled page does it: what the page lists, then the run with the page's scope and window. */
async function payAllDue(
  database: Database,
  scope: BookScope,
  dueBy: CivilDate,
  more: Partial<InstallmentRun> = {},
) {
  const waiting = await listWaitingEntries(database.client, {
    scope,
    dueBy: null,
    kinds: null,
    accountId: null,
  });
  const { loans } = planBatchPay(waiting, {
    accounts: [],
    books: [],
    categories: [],
    newId: () => 'x' as EntryId,
    now: utcMillis(50_000),
    today: TODAY,
    kinds: ['upcoming'],
  });
  const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(database) });
  return act(() =>
    result.current.mutateAsync({
      plans: [],
      fields: RESOLUTION_FIELDS,
      loans: {
        steps: loans,
        today: TODAY,
        scope,
        dueBy,
        originalDay: false,
        eligible: () => true,
        ...more,
      },
    }),
  );
}

const paid = async (database: Database, loanId: LoanId) =>
  (
    await database.client.query<{ n: number }>(
      `SELECT COUNT(*) AS n FROM entries
       WHERE loan_id = ? AND kind = 'loan-payment' AND status = 'posted'`,
      [loanId],
    )
  )[0]?.n;

describe('Pay all due on Installments in one Book', () => {
  it('in Home pays the Home Loan and leaves the Shop Loan waiting', async () => {
    const database = await openTwoBooks();
    await payAllDue(database, { kind: 'one', bookId: HOME_BOOK_ID }, TODAY);
    expect(await paid(database, HOME_LOAN)).toBe(2);
    expect(await paid(database, SHOP_LOAN)).toBe(0);
  });

  it('in the Shop Book pays the Shop Loan and leaves the Home Loan waiting', async () => {
    const database = await openTwoBooks();
    await payAllDue(database, { kind: 'one', bookId: SHOP }, TODAY);
    expect(await paid(database, SHOP_LOAN)).toBe(2);
    expect(await paid(database, HOME_LOAN)).toBe(0);
  });

  it('stops at the page window: nothing past the last Due date it lists is paid', async () => {
    const database = await openTwoBooks();
    await payAllDue(database, { kind: 'one', bookId: HOME_BOOK_ID }, date('2027-01-31'));
    expect(await paid(database, HOME_LOAN)).toBe(1);
  });
});

describe('An Installment that another write holds', () => {
  const HOME: BookScope = { kind: 'one', bookId: HOME_BOOK_ID };

  it('held only once a later pass reads it: is left out, and counted once', async () => {
    const database = await openTwoBooks();
    let asked = 0;
    const among: NonNullable<InstallmentRun['held']>['among'] = (waiting) => {
      asked += 1;
      return new Set(asked === 1 ? [] : waiting.map((row) => row.id));
    };
    const held = { among, hold: <T,>(_: LoanId, write: Promise<T>) => write, waiting: [] };
    const result = await payAllDue(database, HOME, TODAY, { held });
    expect(await paid(database, HOME_LOAN)).toBe(1);
    expect(result).toMatchObject({ loanRefused: 1 });
    expect(result.loanUndos).toHaveLength(1);
    // No longer held: the next run pays it.
    await payAllDue(database, HOME, TODAY);
    expect(await paid(database, HOME_LOAN)).toBe(2);
  });

  it('left out at the press: no later pass pays it, though it is free by then', async () => {
    const database = await openTwoBooks();
    const rows = await listWaitingEntries(database.client, {
      scope: HOME,
      dueBy: TODAY,
      kinds: null,
      accountId: null,
    });
    const last = rows.map((row) => row.id).slice(-1);
    const result = await payAllDue(database, HOME, TODAY, { skip: new Set(last) });
    expect(await paid(database, HOME_LOAN)).toBe(1);
    expect(result).toMatchObject({ loanRefused: 0 });
  });
});
