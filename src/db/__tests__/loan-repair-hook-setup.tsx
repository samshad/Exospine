import type { CategoryId, Entry, LoanId, SetOption } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import { m } from '../../domain/loans/__tests__/loan-fixtures';
import {
  FOUR,
  paid,
  planLoan,
  planOf,
  principal,
} from '../../domain/loans/__tests__/loan-fault-fixtures';
import type { SqlValue } from '../client/db-client';
import {
  type LateLoanRepair,
  type LateLoanRepairUndo,
  type LoanRepairUndo,
  useLoan,
  useLoanEntryCount,
  useLoanFault,
  useRepairLoan,
  useUndoLoanRepair,
} from '../loans';
import { readLoanRepair } from '../repositories/loan-repair-repository';
import type { Database } from '../startup/start-database';
import { loanStatement } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { entrySeed } from '../testing/seeds';
import { start as startLoans } from './forgive-respread-setup';

export const DOUBLED = 'l1' as LoanId;

const small = { amount: m(20000) };
/** The repair leaves the terms as they are, or it changes the count from 4 to 8. */
export const CASES: readonly [string, readonly Entry[]][] = [
  ['the terms stay', [...planOf(1, FOUR), ...planOf(2, FOUR)]],
  [
    'the terms change',
    [
      ...[1, 2, 3, 4].map((n) => paid(`p${String(n)}`, { amount: m(5000) })),
      ...planOf(1, FOUR, small),
      ...planOf(2, FOUR, small),
    ],
  ],
];

/** The page of the doubled Loan in one tab. `late` is what its kept presses and Undos came to. */
function page(database: Database) {
  const late: (LateLoanRepair | LateLoanRepairUndo)[] = [];
  const { result, unmount } = renderHook(
    () => ({
      repair: useRepairLoan((one) => late.push(one)),
      undo: useUndoLoanRepair((one) => late.push(one)),
      fault: useLoanFault(DOUBLED).data,
      loan: useLoan(DOUBLED).data?.loan,
      rows: useLoanEntryCount(DOUBLED).data,
    }),
    { wrapper: wrapperFor(database) },
  );
  return {
    late,
    unmount,
    shown: () => result.current,
    press: (seen: SetOption) => result.current.repair.mutateAsync({ loanId: DOUBLED, seen }),
    undo: (undo: LoanRepairUndo) => result.current.undo.mutateAsync(undo),
  };
}

/** One stored database with the doubled Loan `rows` beside the Loan of `forgive-respread-setup`. */
export async function start(rows: readonly Entry[]) {
  const s = await startLoans();
  const { db } = s;
  await db.transaction([
    {
      sql: `INSERT INTO categories (id, name, kind, parent_id, created_at, updated_at) VALUES ('cat-groceries', 'Test food', 'expense', NULL, 0, 0)`,
    },
    loanStatement(planLoan({ id: DOUBLED, countedCategoryId: 'cat-groceries' as CategoryId })),
    ...entrySeed([principal(), ...rows].map((row) => ({ ...row, loanId: DOUBLED }))),
  ]);
  const table = (name: string) =>
    db.query<Record<string, SqlValue>>(`SELECT * FROM ${name} ORDER BY id`);
  const stored = async () => ({
    entries: await table('entries'),
    loans: await table('loans'),
    bin: await table('recently_deleted'),
    markers: await table('delete_markers'),
  });
  const seen = async () => {
    const option = (await readLoanRepair(db, DOUBLED))?.choice.options[0];
    if (option === undefined) throw new Error('no way out');
    return option;
  };
  /** How many writes reach storage from now on. */
  const countWrites = () => {
    const works = db.transaction.bind(db);
    let sent = 0;
    db.transaction = (statements) => {
      sent += 1;
      return works(statements);
    };
    return () => sent;
  };
  /** The Entries on the Loan, the items in Recently Deleted, and the count of its terms. */
  const facts = async () => {
    const { entries, bin, loans } = await stored();
    return {
      rows: entries.filter((row) => row.loan_id === DOUBLED).length,
      bin: bin.length,
      count: loans.find((row) => row.id === DOUBLED)?.installment_count,
    };
  };
  const here = page(s.database);
  /** Presses once and gives what the Undo needs. */
  const pressed = async () => {
    const option = await seen();
    const result = await act(() => here.press(option));
    if (result.kind !== 'written') throw new Error(result.kind);
    return result.undo;
  };
  return { ...s, here, page, stored, seen, countWrites, facts, pressed };
}

export type Started = Awaited<ReturnType<typeof start>>;

/** Repaired once: 4 rows went to Recently Deleted, and the count fits what stays. */
export async function expectRepaired({ facts }: Started, rows: readonly Entry[]) {
  const count = rows.length === 8 ? 4 : 8;
  expect(await facts()).toEqual({ rows: rows.length + 1 - 4, bin: 4, count });
}

/** The page shows the Loan with this many Entries, doubled or not. */
export const expectShown = ({ here }: Started, rows: number, fault: 'doubled' | null) =>
  waitFor(() => {
    const shown = here.shown();
    expect([shown.rows, shown.fault === null ? null : shown.fault?.kind]).toEqual([rows, fault]);
  });

/** What another tab does to the Loan meanwhile. */
export const EVENTS: readonly [string, string][] = [
  [
    'a payment',
    `UPDATE entries SET status = 'posted', updated_at = updated_at + 1 WHERE id = 'w-1-2027-01-10'`,
  ],
  [
    'an edit of the Loan',
    `UPDATE loans SET name = 'x', updated_at = updated_at + 1 WHERE id = 'l1'`,
  ],
];
