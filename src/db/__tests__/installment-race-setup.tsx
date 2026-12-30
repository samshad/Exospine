import { type EntryId, utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import {
  type LatePayment,
  type LoanActionResult,
  type PaymentResult,
  usePayLoan,
  useUndoLoanAction,
} from '../hooks/use-loan-actions';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { listWaitingEntries } from '../repositories/schedule-queries';
import { type Database, startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { testLoan } from '../testing/loan-fixture';
import type { TabOwnership } from '../tabs/tab-ownership';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { date, INSTALLMENTS, LOAN } from './loan-action-setup';

/** Only the first Installment (10 Jan 2027) is due. */
export const TODAY = date('2027-01-20');
const ANY = { scope: { kind: 'all' }, dueBy: null, kinds: null, accountId: null } as const;

/** Storage a test can break: `failing` writes, `held` ones, or `silent`: no call is answered. */
interface Disk {
  failing: boolean;
  held: (() => void)[] | null;
  silent: boolean;
}

const never = () => new Promise<never>(() => undefined);

const open: Database[] = [];
afterEach(() => {
  for (const database of open.splice(0)) database.tracker.stop();
});

/**
 * An Installments Loan (4 x 250.00) in one stored database. `disk.failing` refuses every write;
 * `disk.held` collects writes instead of running them, so that a test picks their order.
 * `tab` opens the database with its own Save Tracker; its hooks get their own query client.
 * `handOver` is the first tab's answer to "Use here"; a call through a closed tab is never answered.
 * `ownership` gives the first tab a real one; `loan` is another Loan than 4 x 250.00.
 */
export async function setUp(ownership?: TabOwnership, loan = INSTALLMENTS) {
  const db: DbClient = await createMemoryClient();
  const disk: Disk = { failing: false, held: null, silent: false };
  const newClient = (closed = false): DbClient => ({
    query: (sql, params) => (closed || disk.silent ? never() : db.query(sql, params)),
    transaction: async (statements: readonly Statement[]) => {
      if (closed || disk.silent) await never();
      if (disk.failing) throw new Error('disk busy');
      const { held } = disk;
      if (held !== null) await new Promise<void>((go) => held.push(go));
      await db.transaction(statements);
    },
    close: () => {
      closed = true;
      return Promise.resolve();
    },
  });
  const storage = createMemoryStorage();
  let handOver = () => Promise.resolve();
  const driven: TabOwnership = {
    ...fixedOwnership(),
    onYieldRequested: (handler) => {
      handOver = handler;
    },
  };
  const tab = async (owned = fixedOwnership(), counts = createMemoryStorage()) => {
    const started = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: owned,
      openClient: () => Promise.resolve(newClient()),
      requestPersistence: () => Promise.resolve(),
      storage: counts,
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
    if (started.kind !== 'ready') throw new Error('database did not start');
    open.push(started.database);
    return started.database;
  };
  const database = await tab(ownership ?? driven, storage);
  /** What the next start says was lost. */
  const lostAtNextStart = async () =>
    (await tab(fixedOwnership(), storage.otherTab())).tracker.getState().lostFromLastSession;
  let n = 0;
  const nextId = () => `s${String((n += 1))}` as EntryId;
  await db.transaction(
    createLoanStatements(testLoan(loan), date('2026-12-01'), nextId, utcMillis(1)),
  );
  const waiting = async () => (await listWaitingEntries(db, ANY)).map((row) => row.amount);
  const [first] = await listWaitingEntries(db, ANY);
  if (first === undefined) throw new Error('fixture');
  const payments = async () =>
    (
      await db.query<{ amount: number }>(
        `SELECT amount FROM entries WHERE loan_id = ? AND kind = 'loan-payment' AND status = 'posted'
         ORDER BY amount`,
        [LOAN],
      )
    ).map((row) => row.amount);
  return {
    db,
    disk,
    database,
    tab,
    first,
    waiting,
    payments,
    handOver: () => handOver(),
    lostAtNextStart,
  };
}

/** A pay button of one tab: `exact` is Pay now, else Record payment. `late` is what a kept one came to; `said` counts "couldn't check" and the "not recorded" after it. */
export function payer(database: Database, paying: EntryId) {
  const late: LoanActionResult[] = [];
  const said = { unchecked: 0, notRecorded: 0 };
  const onLate = (one: LatePayment) => {
    if (one.kind === 'unchecked') said.unchecked += 1;
    else if (one.kind === 'not-recorded') said.notRecorded += 1;
    else late.push(one);
  };
  const { result } = renderHook(() => ({ pay: usePayLoan(onLate), undo: useUndoLoanAction() }), {
    wrapper: wrapperFor(database),
  });
  const press = (exact: boolean, amount = 25000) =>
    result.current.pay.mutateAsync({
      loanId: LOAN,
      seen: null,
      amount,
      date: TODAY,
      today: TODAY,
      accountId: null,
      paying,
      ...(exact ? { exact } : {}),
    });
  return { late, said, press, undo: () => result.current.undo };
}

/** How many payments a result can undo: 1 when it was written, 0 when it was not. */
export const undoable = (result: LatePayment | PaymentResult) => {
  if (result.kind === 'done') return result.undo.created.length;
  return result.kind === 'refused' ? result.reason : result.kind;
};

/** Presses each in turn while storage refuses writes, then lets storage recover. */
export async function keptThenSaved(
  { disk, database }: Awaited<ReturnType<typeof setUp>>,
  presses: readonly (() => Promise<unknown>)[],
) {
  disk.failing = true;
  await act(async () => {
    for (const press of presses) await expect(press()).rejects.toThrow('Not saved yet');
  });
  disk.failing = false;
  await act(() => database.tracker.flush());
}

/** Starts both while writes are held, waits until both are planned, then writes them in `order`. */
export async function raced<A, B>(
  { disk }: Awaited<ReturnType<typeof setUp>>,
  first: () => Promise<A>,
  second: () => Promise<B>,
): Promise<[A, B]> {
  const held: (() => void)[] = [];
  disk.held = held;
  let done: [A, B] | undefined;
  await act(async () => {
    const one = first();
    await waitFor(() => {
      expect(held).toHaveLength(1);
    });
    const two = second();
    await waitFor(() => {
      expect(held).toHaveLength(2);
    });
    disk.held = null;
    held[0]?.();
    const a = await one;
    held[1]?.();
    done = [a, await two];
  });
  if (done === undefined) throw new Error('not raced');
  return done;
}
