import { type EntryId, type Loan, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect } from 'vitest';

import type { Statement } from '../client/db-client';
import {
  type LatePayment,
  useDeleteLoan,
  useForgiveLoan,
  usePayLoan,
  useRespreadLoan,
  useUndoLoanAction,
} from '../loans';
import type { Database } from '../startup/start-database';
import { wrapperFor } from '../testing/query-wrapper';
import { setUp, TODAY } from './installment-race-setup';
import { LOAN } from './loan-action-setup';

export type Which = 'forgive' | 'respread';
export const BOTH: readonly Which[] = ['forgive', 'respread'];
/** The waiting set a Respread of the untouched Loan of `start` leaves. */
export const THREE = [33333, 33333, 33334];

/** `done`, the reason of a refusal, or what else became of it. */
export const said = (result: LatePayment | { kind: 'refused'; reason: string }): string =>
  result.kind === 'refused' ? result.reason : result.kind;

/** The Loan page of one tab. `late` is what its kept Forgive and Respread came to. */
export function page(database: Database) {
  const late: string[] = [];
  const onLate = (result: LatePayment) => late.push(said(result));
  const { result } = renderHook(
    () => ({
      forgive: useForgiveLoan(onLate),
      respread: useRespreadLoan(onLate),
      pay: usePayLoan(),
      undo: useUndoLoanAction(),
      remove: useDeleteLoan(),
    }),
    { wrapper: wrapperFor(database) },
  );
  const hooks = () => result.current;
  return {
    late,
    hooks,
    /** Forgive with `left` on its dialog, or Respread. */
    press: (which: Which, left = 100000) =>
      which === 'forgive'
        ? hooks().forgive.mutateAsync({
            loanId: LOAN,
            seen: null,
            date: TODAY,
            categoryId: null,
            left,
          })
        : hooks().respread.mutateAsync({ loanId: LOAN }),
    /** Record payment; `paying` null is what a dialog sends when nothing waited as it opened. */
    pay: (amount: number, paying: EntryId | null = null) =>
      hooks().pay.mutateAsync({
        loanId: LOAN,
        seen: null,
        amount,
        date: TODAY,
        today: TODAY,
        accountId: null,
        paying,
      }),
  };
}

/** 1,000.00 is left, but only 3 x 250.00 wait: one Installment was deleted, so a Respread has work. */
export async function start(loan?: Partial<Loan>) {
  const setup = await setUp(undefined, loan);
  const { db, disk, database, first } = setup;
  await db.transaction([{ sql: 'DELETE FROM entries WHERE id = ?', params: [first.id] }]);
  const amounts = async (where: string) =>
    (
      await db.query<{ amount: number }>(
        `SELECT amount FROM entries WHERE loan_id = ? AND ${where} ORDER BY occurred_on, id`,
        [LOAN],
      )
    ).map((row) => row.amount);
  const forgiven = () => amounts("kind = 'loan-forgiveness'");
  const waiting = () => amounts("status = 'scheduled'");
  const flush = async () => {
    await act(() => database.tracker.flush());
    // What follows a late save runs as an after-step.
    await act(() => database.tracker.finish());
  };
  const keep = async (press: () => Promise<unknown>) => {
    disk.failing = true;
    await act(() => expect(press()).rejects.toThrow('Not saved yet'));
    disk.failing = false;
  };
  /** The write lands, but its answer never comes, so the Save Tracker keeps it. */
  const loseAnswer = async (press: () => Promise<unknown>) => {
    const works = db.transaction.bind(db);
    db.transaction = async (statements) => {
      await works(statements);
      throw new Error('answer lost');
    };
    await act(() => expect(press()).rejects.toThrow('Not saved yet'));
    db.transaction = works;
  };
  /** Written past the Save Tracker, so before what waits. */
  const meanwhile = (...statements: Statement[]) => db.transaction(statements);
  const waitingIds = async () =>
    (
      await db.query<{ id: EntryId }>(
        "SELECT id FROM entries WHERE status = 'scheduled' ORDER BY occurred_on",
      )
    ).map((row) => row.id);
  return {
    ...setup,
    here: page(database),
    otherTab: async () => page(await setup.tab()),
    forgiven,
    waiting,
    waitingIds,
    flush,
    keep,
    loseAnswer,
    meanwhile,
    unsaved: () => database.tracker.getState().unsavedCount,
  };
}

export type Started = Awaited<ReturnType<typeof start>>;

/** Forgiven once with nothing waiting, or one even set and nothing forgiven. */
export async function expectOnce({ forgiven, waiting }: Started, which: Which, set = THREE) {
  expect(await forgiven()).toEqual(which === 'forgive' ? [100000] : []);
  expect(await waiting()).toEqual(which === 'forgive' ? [] : set);
}

/** The Loan as if it was renamed: only its stamp counts here. */
export const touchLoan = (): Statement => ({
  sql: 'UPDATE loans SET updated_at = updated_at + ? WHERE id = ?',
  params: [utcMillis(1), LOAN],
});
