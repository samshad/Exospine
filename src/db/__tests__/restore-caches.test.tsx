import {
  ATTACHMENT_LIMITS,
  type EntryId,
  type LoanId,
  loanStepOf,
  type LoanUndo,
  utcMillis,
} from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import type { ReadClient } from '../client/db-client';
import type { InstallmentRun } from '../hooks/installment-run';
import { noteOwnWrite, ownPressBetween } from '../hooks/own-entry-writes';
import { landedPayments, MAX_PLANS, planIfNotLanded } from '../hooks/plan-if-not-landed';
import { useBackupRestore } from '../hooks/use-backup-restore';
import { useInstallmentPay } from '../hooks/use-resolution-writes';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { listWaitingEntries } from '../repositories/schedule-queries';
import type { Database } from '../startup/start-database';
import { openBinDatabase } from '../testing/bin-fixture';
import { testLoan } from '../testing/loan-fixture';
import { date, INSTALLMENTS, LOAN } from './loan-action-setup';

const TODAY = date('2027-01-20');
const ENTRY = 'e1' as EntryId;

/** Stands for an open database where only its identity counts. */
const someClient = () => ({}) as ReadClient;

/** An open database with an Installments Loan, and the run that pays its first Installment. */
async function openWithRun() {
  const database = await openBinDatabase();
  let n = 0;
  await database.tracker.write(
    'entry:seed-loan',
    createLoanStatements(
      testLoan(INSTALLMENTS),
      date('2026-12-01'),
      () => `s${String((n += 1))}` as EntryId,
      utcMillis(1),
    ),
  );
  const any = { scope: { kind: 'all' }, dueBy: null, kinds: null, accountId: null } as const;
  const [row] = await listWaitingEntries(database.client, any);
  const step = row && loanStepOf(row, TODAY, null);
  if (!step) throw new Error('fixture');
  const run: InstallmentRun = {
    steps: [step],
    today: TODAY,
    scope: { kind: 'all' },
    dueBy: TODAY,
    originalDay: false,
    eligible: () => true,
  };
  return { database, run };
}

/** Holds the next read of the database until `release` is called. */
function holdFirstRead({ client }: Database) {
  const query = client.query.bind(client);
  let release = (): unknown => undefined;
  const gate = new Promise((go) => {
    release = () => {
      go(null);
    };
  });
  client.query = async (sql, params) => {
    client.query = query;
    await gate;
    return query(sql, params);
  };
  return release;
}

const tools = (plans: number) => ({
  again: <T,>(run: () => Promise<T>) => run(),
  notWritten: () => undefined,
  saidUnchecked: () => false,
  plans: () => plans,
});

function payerOf(database: Database) {
  const { result } = renderHook(() => useInstallmentPay(), { wrapper: wrapperFor(database) });
  return (run: InstallmentRun) => {
    const state = { done: false, paid: 0 };
    const promise = result.current(run).then((paid) => {
      state.done = true;
      state.paid = paid.undos.length;
    });
    return { state, promise };
  };
}

describe('the queue of Installment runs', () => {
  it('does not hold a run of one database for a slow run of another', async () => {
    const a = await openWithRun();
    const b = await openWithRun();
    const release = holdFirstRead(a.database);
    const one = payerOf(a.database)(a.run);
    const two = payerOf(b.database)(b.run);
    await act(() =>
      waitFor(() => {
        expect(two.state).toEqual({ done: true, paid: 1 });
      }),
    );
    expect(one.state.done).toBe(false);
    release();
    await act(() => one.promise);
    expect(one.state.paid).toBe(1);
  });

  it('runs two runs of one database one after the other', async () => {
    const a = await openWithRun();
    const release = holdFirstRead(a.database);
    const pay = payerOf(a.database);
    const one = pay(a.run);
    const two = pay(a.run);
    await new Promise((go) => setTimeout(go, 50));
    expect(two.state.done).toBe(false);
    release();
    await act(() => Promise.all([one.promise, two.promise]));
    expect([one.state.paid, two.state.paid]).toEqual([1, 0]);
  });
});

/** A payment of this page of the Loan, known to have landed, that created this row. */
const land = (client: ReadClient, id: string, loanId: LoanId = LOAN) =>
  planIfNotLanded(
    client,
    { created: [{ id: id as EntryId }] } as unknown as LoanUndo,
    { loanId, landedBefore: 0, created: [] },
    tools(1),
    () => Promise.resolve({ created: [] }),
    () => Promise.resolve(true),
  );

const note = (client: ReadClient, id: EntryId, base: number) => {
  noteOwnWrite(client, id, { press: 1, base, stamp: base + 1 });
};
const press = (client: ReadClient, id: EntryId, from: number, to: number) =>
  ownPressBetween(client, id, { from: utcMillis(from), to: utcMillis(to), press: 2 });

describe('after a Restore', () => {
  async function withCaches() {
    const database = await openBinDatabase();
    const { client } = database;
    note(client, ENTRY, 1);
    await land(client, 'p1');
    const { result } = renderHook(() => useBackupRestore(), { wrapper: wrapperFor(database) });
    const restore = (rawText: string) =>
      result.current.restoreBackup.mutateAsync({ rawText, safetyBackup: false });
    const backup = () => result.current.exportBackup();
    return { client, restore, backup };
  }

  it('forgets the planned edits and the landed payments', async () => {
    const { client, restore, backup } = await withCaches();
    const { json } = await act(backup);
    await act(() => restore(json));
    expect(press(client, ENTRY, 1, 2)).toBeNull();
    expect(landedPayments(client, LOAN)).toBe(0);
  });

  it('keeps both when the Restore is refused', async () => {
    const { client, restore } = await withCaches();
    await act(() => expect(restore('nonsense')).rejects.toThrow());
    expect(press(client, ENTRY, 1, 2)).toBe(1);
    expect(landedPayments(client, LOAN)).toBe(1);
  });

  it('gives a press planned before it no less than its own plans', async () => {
    const plan = { created: [] };
    const next = await planIfNotLanded(
      someClient(),
      { created: [] } as unknown as LoanUndo,
      { loanId: LOAN, landedBefore: 3, created: [] },
      tools(MAX_PLANS - 1),
      () => Promise.resolve(plan),
      () => Promise.resolve(false),
    );
    expect(next).toBe(plan);
  });
});

describe('the size of the caches', () => {
  it('keeps the newest 32 planned edits of an Entry, and one more for each Attachment it may hold', () => {
    const client = someClient();
    const kept = 32 + ATTACHMENT_LIMITS.perEntryMax;
    for (let stamp = 1; stamp <= kept + 1; stamp += 1) note(client, ENTRY, stamp);
    expect(press(client, ENTRY, 1, kept + 2)).toBeNull();
    expect(press(client, ENTRY, 2, kept + 2)).toBe(1);
  });

  it('keeps 500 Entries and drops the one written longest ago', () => {
    const client = someClient();
    const id = (n: number) => `e${String(n)}` as EntryId;
    for (let n = 0; n < 500; n += 1) note(client, id(n), 1);
    note(client, id(0), 2);
    note(client, id(500), 1);
    expect(press(client, id(1), 1, 2)).toBeNull();
    expect(press(client, id(0), 1, 3)).toBe(1);
    expect(press(client, id(2), 1, 2)).toBe(1);
    expect(press(client, id(500), 1, 2)).toBe(1);
  });

  it('counts each landed payment once, also past 200', async () => {
    const client = someClient();
    for (let n = 1; n <= 250; n += 1) {
      await land(client, `p${String(n)}`);
      expect(landedPayments(client, LOAN)).toBe(n);
    }
    await land(client, 'p250');
    await land(client, 'p51');
    expect(landedPayments(client, LOAN)).toBe(250);
  });
});
