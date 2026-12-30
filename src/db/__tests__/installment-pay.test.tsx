import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  type EntryId,
  loanStepOf,
  type MinorUnits,
  planBatchPay,
  RESOLUTION_FIELDS,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { accountStatement, testAccount, wrapperFor } from '@/db/testing';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { usePayLoan } from '../hooks/use-loan-actions';
import { useResolve } from '../hooks/use-resolution-writes';
import { listAccounts } from '../repositories/accounts-repository';
import { payLoan } from '../repositories/loan-actions-repository';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { listWaitingEntries } from '../repositories/schedule-queries';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import type { Database } from '../startup/start-database';
import { openBinDatabase } from '../testing/bin-fixture';
import { testLoan } from '../testing/loan-fixture';
import { date, INSTALLMENTS, LOAN } from './loan-action-setup';

const TODAY = date('2027-02-20');
const NOW = utcMillis(50_000);
/** Every Book, every Installment due by `TODAY`: what Auto-pay reads for its next passes. */
const ALL_DUE = { scope: { kind: 'all' }, dueBy: TODAY } as const;
const ANY = { scope: { kind: 'all' }, dueBy: null, kinds: null, accountId: null } as const;

/** An Installments Loan (250.00 on 10 Jan, 10 Feb, 10 Mar, 10 Apr 2027) started 1 Dec 2026. */
async function openInstallments(
  on: readonly ('upcoming' | 'originalDay')[] = [],
  startOn = '2026-12-01',
  off: readonly 'originalDay'[] = [],
): Promise<Database> {
  const database = await openBinDatabase();
  let n = 0;
  await database.tracker.write('entry:seed-loan', [
    ...createLoanStatements(
      testLoan(INSTALLMENTS),
      date(startOn),
      () => `s${String((n += 1))}` as EntryId,
      utcMillis(1),
    ),
    ...on.map((key) => setAutoPaySettingStatement(key, true, NOW)),
    ...off.map((key) => setAutoPaySettingStatement(key, false, NOW)),
  ]);
  return database;
}

const waitingRows = (database: Database) => listWaitingEntries(database.client, ANY);
const payments = (database: Database) =>
  database.client.query<{ status: string; occurred_on: string; amount: number }>(
    `SELECT status, occurred_on, amount FROM entries
     WHERE loan_id = ? AND kind = 'loan-payment' AND status = 'posted' ORDER BY occurred_on`,
    [LOAN],
  );
const amounts = async (database: Database) =>
  (await waitingRows(database)).map((row) => row.amount);

/** Pay now or the editor's Mark paid on Installment `index`: the domain step, then the one loan payment. */
async function mark(
  database: Database,
  index: number,
  paidOn: CivilDate,
  amount: number | null,
  accountId: AccountId | null = null,
) {
  const row = (await waitingRows(database))[index];
  if (row === undefined) throw new Error('no such Installment');
  const step = loanStepOf({ ...row, accountId }, paidOn, amount as MinorUnits | null);
  if (step === null) throw new Error('not a loan step');
  const { result } = renderHook(() => usePayLoan(), { wrapper: wrapperFor(database) });
  const { rowId, paidOn: date, ...rest } = step;
  return act(() => result.current.mutateAsync({ ...rest, paying: rowId, date, today: TODAY }));
}

describe('Pay now and Mark paid on an Installment', () => {
  it('pays with the row amount, today and No account, and the Installment goes', async () => {
    const database = await openInstallments();
    const done = await mark(database, 0, TODAY, null);
    expect(await payments(database)).toEqual([
      { status: 'posted', occurred_on: TODAY, amount: 25000 },
    ]);
    expect(await amounts(database)).toEqual([25000, 25000, 25000]);
    expect(done.kind).toBe('done');
  });

  it('uses the editor paid date and amount; a shortfall lands on the last Installment', async () => {
    const database = await openInstallments();
    await mark(database, 0, date('2027-02-12'), 20000);
    expect(await payments(database)).toEqual([
      { status: 'posted', occurred_on: '2027-02-12', amount: 20000 },
    ]);
    expect(await amounts(database)).toEqual([25000, 25000, 30000]);
  });

  it('an overpay of the Installment trims the last ones', async () => {
    const database = await openInstallments();
    await mark(database, 0, TODAY, 30000);
    expect(await amounts(database)).toEqual([25000, 25000, 20000]);
  });

  it('leaves the row Scheduled and refuses overpay, a closed Account and a date before the Loan starts', async () => {
    const database = await openInstallments();
    await database.tracker.write('entry:seed-account', [
      accountStatement(testAccount({ id: 'shut' as AccountId, isClosed: true })),
    ]);
    const refusals = [
      await mark(database, 0, TODAY, 100001),
      await mark(database, 0, TODAY, null, 'shut' as AccountId),
      await mark(database, 0, date('2026-11-30'), null),
    ];
    expect(refusals).toEqual([
      { kind: 'refused', reason: 'above-remaining' },
      { kind: 'refused', reason: 'account' },
      { kind: 'refused', reason: 'before-start' },
    ]);
    expect(await payments(database)).toEqual([]);
    expect(await amounts(database)).toEqual([25000, 25000, 25000, 25000]);
  });
});

describe('Pay all due on Installments', () => {
  it('pays the oldest due one, then the next, until none is due, one Undo each in pay order', async () => {
    const database = await openInstallments();
    const waiting = await waitingRows(database);
    const { loans, blocked } = planBatchPay(waiting, {
      accounts: [],
      books: [],
      categories: [],
      fallbackId: () => 'x',
      now: NOW,
      today: TODAY,
      kinds: ['upcoming'],
    });
    expect(loans).toHaveLength(1);
    const run = {
      steps: loans,
      today: TODAY,
      ...ALL_DUE,
      originalDay: false,
      eligible: () => true,
    };
    const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(database) });
    const done = await act(() =>
      result.current.mutateAsync({ plans: [], fields: RESOLUTION_FIELDS, loans: run }),
    );
    expect(blocked).toBe(0);
    expect(done.loanUndos).toHaveLength(2);
    expect((await payments(database)).map((row) => row.occurred_on)).toEqual([TODAY, TODAY]);
    expect(await amounts(database)).toEqual([25000, 25000]);
  });
});

describe('Pay all due when the Loan refuses one', () => {
  it('counts it, leaves it waiting and pays the next one of the Loan', async () => {
    const database = await openInstallments();
    const [first] = await waitingRows(database);
    if (first === undefined) throw new Error('fixture');
    const step = loanStepOf(first, TODAY, null);
    if (step === null) throw new Error('not a loan step');
    const loans = {
      steps: [{ ...step, amount: 100001 }],
      today: TODAY,
      ...ALL_DUE,
      originalDay: false,
      eligible: () => true,
    };
    const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(database) });
    const done = await act(() =>
      result.current.mutateAsync({ plans: [], fields: RESOLUTION_FIELDS, loans }),
    );
    expect(done.loanRefused).toBe(1);
    expect(done.loanUndos).toHaveLength(1);
    expect((await waitingRows(database)).map((row) => row.dueOn)).toEqual([
      '2027-01-10',
      '2027-03-10',
      '2027-04-10',
    ]);
  });
});

describe('payLoan on an Installment already paid', () => {
  it('writes nothing the second time', async () => {
    const database = await openInstallments();
    const [first] = await waitingRows(database);
    if (first === undefined) throw new Error('fixture');
    const input = {
      loanId: LOAN,
      seen: null,
      amount: 25000,
      date: TODAY,
      today: TODAY,
      accountId: null,
      paying: first.id,
      exact: true,
    };
    const env = { nextId: () => 'p1' as EntryId, groupId: 'g', now: NOW, stamp: 'now' as const };
    const one = await payLoan(database.client, input, env);
    if (!one.ok) throw new Error('refused');
    await database.tracker.write('loan-action:one', one.value.statements);
    const two = await payLoan(database.client, input, { ...env, nextId: () => 'p2' as EntryId });
    expect(two.ok && two.value.statements).toEqual([]);
    expect(await payments(database)).toHaveLength(1);
  });
});

/** 260.00 a month from an Account: 250.00 of the Loan and 10.00 of interest, the last one no other. */
async function openWithInterest(): Promise<Database> {
  const database = await openBinDatabase();
  const account = 'acc-1' as AccountId;
  let n = 0;
  await database.tracker.write('entry:seed-loan', [
    accountStatement(testAccount({ id: account })),
    ...createLoanStatements(
      testLoan({
        ...INSTALLMENTS,
        startMode: 'account',
        accountId: account,
        installmentPaymentAmount: 26000 as MinorUnits,
        interestCategoryId: 'bank' as CategoryId,
      }),
      date('2026-12-01'),
      () => `s${String((n += 1))}` as EntryId,
      utcMillis(1),
    ),
  ]);
  // Its own interest on the second one, so that no row can take another's.
  await database.tracker.write('entry:other-interest', [
    {
      sql: "UPDATE entries SET loan_interest_amount = 700 WHERE due_on = '2027-02-10'",
      params: [],
    },
  ]);
  return database;
}

const interests = async (database: Database) =>
  (
    await database.client.query<{ interest: number | null }>(
      `SELECT loan_interest_amount AS interest FROM entries
       WHERE kind = 'loan-payment' AND status = 'posted' ORDER BY created_at, id`,
    )
  ).map((row) => row.interest);

describe('paying Installments with interest', () => {
  it('Pay all posts each row with its own interest', async () => {
    const database = await openWithInterest();
    const { loans } = planBatchPay(await waitingRows(database), {
      accounts: await listAccounts(database.client),
      books: [],
      categories: [],
      fallbackId: () => 'x',
      now: NOW,
      today: TODAY,
      kinds: ['upcoming'],
    });
    const run = {
      steps: loans,
      today: TODAY,
      ...ALL_DUE,
      originalDay: false,
      eligible: () => true,
    };
    const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(database) });
    await act(() =>
      result.current.mutateAsync({ plans: [], fields: RESOLUTION_FIELDS, loans: run }),
    );
    expect((await interests(database)).sort()).toEqual([1000, 700].sort());
  });
});

describe('Auto-pay and Installments', () => {
  const run = (database: Database) => {
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    return () => act(() => result.current.mutateAsync({ today: TODAY }));
  };

  it('leaves Installments alone with the Upcoming switch off', async () => {
    const database = await openInstallments();
    expect((await run(database)()).paid).toBe(0);
    expect(await payments(database)).toEqual([]);
    expect(await amounts(database)).toEqual([25000, 25000, 25000, 25000]);
  });

  it('pays every due Installment with it on and the original-day switch off, dated today', async () => {
    const database = await openInstallments(['upcoming'], '2026-12-01', ['originalDay']);
    expect((await run(database)()).paid).toBe(2);
    expect((await payments(database)).map((row) => row.occurred_on)).toEqual([TODAY, TODAY]);
    expect(await amounts(database)).toEqual([25000, 25000]);
  });

  it('dates each on its Due date with Mark as paid on original day on', async () => {
    const database = await openInstallments(['upcoming', 'originalDay']);
    await run(database)();
    expect((await payments(database)).map((row) => row.occurred_on)).toEqual([
      '2027-01-10',
      '2027-02-10',
    ]);
  });

  it('leaves an Installment due before the Loan started waiting, and pays the later one', async () => {
    const database = await openInstallments(['upcoming', 'originalDay'], '2027-01-15');
    expect((await run(database)()).paid).toBe(1);
    expect((await payments(database)).map((row) => row.occurred_on)).toEqual(['2027-02-10']);
    expect((await waitingRows(database)).map((row) => row.dueOn)).toEqual([
      '2027-01-10',
      '2027-03-10',
      '2027-04-10',
    ]);
  });

  it('pays an Installment once across two runs, one after the other', async () => {
    const database = await openInstallments(['upcoming']);
    const go = run(database);
    expect((await go()).paid).toBe(2);
    expect((await go()).paid).toBe(0);
    expect(await payments(database)).toHaveLength(2);
  });

  it('pays an Installment once when two runs start together', async () => {
    const database = await openInstallments(['upcoming']);
    const one = run(database);
    const two = run(database);
    const [first, second] = await Promise.all([one(), two()]);
    expect(first.paid + second.paid).toBe(2);
    expect(await payments(database)).toHaveLength(2);
    expect(await amounts(database)).toEqual([25000, 25000]);
  });
});
