/** An Installment stored without a Due date (a Backup can bring one) is paid on its own date (#696). */
import { loanStepOf, planBatchPay, RESOLUTION_FIELDS, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { usePayLoan, useUndoLoanAction } from '../hooks/use-loan-actions';
import { useResolve } from '../hooks/use-resolution-writes';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { listWaitingEntries } from '../repositories/schedule-queries';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import type { Database } from '../startup/start-database';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testLoan } from '../testing/loan-fixture';
import { date, INSTALLMENTS } from './loan-action-setup';
import { eid } from './schedule-fixtures';

const TODAY = date('2027-01-20');
const ALL_DUE = { scope: { kind: 'all' }, dueBy: TODAY } as const;

/** 250.00 due 10 Jan (stored without `due_on`), 10 Feb, 10 Mar and 10 Apr 2027. */
async function opened(): Promise<Database> {
  const database = await openBinDatabase();
  let n = 0;
  await writeBin(database, [
    ...createLoanStatements(
      testLoan(INSTALLMENTS),
      date('2026-12-01'),
      () => eid(`s${String((n += 1))}`),
      utcMillis(1),
    ),
    { sql: "UPDATE entries SET due_on = NULL WHERE occurred_on = '2027-01-10'", params: [] },
    setAutoPaySettingStatement('upcoming', true, utcMillis(1)),
    setAutoPaySettingStatement('originalDay', true, utcMillis(1)),
  ]);
  return database;
}

const rows = async (database: Database) =>
  (
    await database.client.query(
      `SELECT status, amount, occurred_on, due_on FROM entries
       WHERE kind = 'loan-payment' ORDER BY occurred_on`,
    )
  ).map((row) => Object.values(row).join(' '));

const due = async (database: Database) => {
  const waiting = await listWaitingEntries(database.client, {
    ...ALL_DUE,
    kinds: null,
    accountId: null,
  });
  expect(waiting.map((row) => row.dueOn)).toEqual(['2027-01-10']);
  return waiting;
};

const LATER = [
  'scheduled 25000 2027-02-10 2027-02-10',
  'scheduled 25000 2027-03-10 2027-03-10',
  'scheduled 25000 2027-04-10 2027-04-10',
];

async function payAlone(database: Database) {
  const [row] = await due(database);
  const step = row && loanStepOf(row, TODAY, null);
  if (!step) throw new Error('fixture');
  const { result } = renderHook(() => usePayLoan(), { wrapper: wrapperFor(database) });
  const { rowId, paidOn, ...rest } = step;
  const done = await act(() =>
    result.current.mutateAsync({ ...rest, paying: rowId, date: paidOn, today: TODAY }),
  );
  return done.kind === 'done' ? [done.undo] : [];
}

async function payAllDue(database: Database) {
  const { loans } = planBatchPay(await due(database), {
    accounts: [],
    books: [],
    categories: [],
    newId: () => eid('unused'),
    now: utcMillis(50_000),
    today: TODAY,
    kinds: ['upcoming'],
  });
  const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(database) });
  const run = {
    steps: loans,
    today: TODAY,
    ...ALL_DUE,
    originalDay: false,
    eligible: () => true,
  };
  const done = await act(() =>
    result.current.mutateAsync({ plans: [], fields: RESOLUTION_FIELDS, loans: run }),
  );
  return done.loanUndos ?? [];
}

describe('an Installment stored without a Due date', () => {
  it.each([
    ['by itself', payAlone],
    ['by "Pay all due"', payAllDue],
  ])('is paid %s, and its Undo has it waiting again on its own date', async (_, pay) => {
    const database = await opened();
    const [undo, ...more] = await pay(database);
    if (undo === undefined) throw new Error('not paid');
    expect(more).toEqual([]);
    expect((await rows(database)).map((row) => row.trim())).toEqual([
      'posted 25000 2027-01-20',
      ...LATER,
    ]);
    const { result } = renderHook(() => useUndoLoanAction(), { wrapper: wrapperFor(database) });
    expect(await act(() => result.current.mutateAsync(undo))).toMatchObject({ kind: 'done' });
    // The row put back holds the Due date it was read with.
    expect(await rows(database)).toEqual(['scheduled 25000 2027-01-10 2027-01-10', ...LATER]);
  });

  it('is paid by Auto-pay on its own date, once', async () => {
    const database = await opened();
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    for (const paid of [1, 0]) {
      const run = await act(() => result.current.mutateAsync({ today: TODAY }));
      expect(run.paid).toBe(paid);
    }
    expect((await rows(database)).map((row) => row.trim())).toEqual([
      'posted 25000 2027-01-10',
      ...LATER,
    ]);
  });
});
