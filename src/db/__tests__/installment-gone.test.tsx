import { type EntryId, type LoanId, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { wrapperFor } from '@/db/testing';

import type { Statement } from '../client/db-client';
import { payInstallment } from '../hooks/pay-installment';
import { usePayLoan } from '../hooks/use-loan-actions';
import { payLoan, readWaitingEntries } from '../repositories/loan-actions-repository';
import { readLoanRows } from '../repositories/loan-rows-read';
import { createLoanStatements, saveLoanStatements } from '../repositories/loan-writes-repository';
import { getLoan } from '../repositories/loans-repository';
import type { Database } from '../startup/start-database';
import { openBinDatabase } from '../testing/bin-fixture';
import { testLoan } from '../testing/loan-fixture';
import { date, INSTALLMENTS, LOAN } from './loan-action-setup';

const TODAY = date('2027-02-20');
const START = date('2026-12-01');
/** When the Loans were stored. A device clock at `BEHIND` was set back since. */
const STORED = 5000;
const BEHIND = 100;
const LATER = 9000;
const OTHER = 'loan-2' as LoanId;

let count = 0;
const nextId = () => `gone-${String((count += 1))}` as EntryId;

afterEach(() => {
  vi.restoreAllMocks();
});

/** A write of another tab, under a key of its own. */
const store = ({ tracker }: Database, statements: readonly Statement[]) =>
  tracker.write(`entry:other-tab-${String((count += 1))}`, [...statements]);

/** Two Loans of four Installments of 250.00; `old` is the soonest one of the first, as a page shows it. */
async function open() {
  const database = await openBinDatabase();
  for (const id of [LOAN, OTHER]) {
    const loan = testLoan({ ...INSTALLMENTS, id });
    await store(database, createLoanStatements(loan, START, nextId, utcMillis(STORED)));
  }
  const [old] = await readWaitingEntries(database.client, LOAN);
  if (old === undefined) throw new Error('fixture');
  return { database, old: old.id };
}

const inputFor = (paying: EntryId | null, loanId = LOAN) => ({
  loanId,
  seen: null,
  amount: 25000,
  date: TODAY,
  today: TODAY,
  accountId: null,
  paying,
});

/** Another tab pays with its clock at `at`. */
async function pay(database: Database, paying: EntryId | null, at: number, loanId = LOAN) {
  const env = { nextId, groupId: `pay-${String(at)}-${loanId}`, now: utcMillis(at) };
  const outcome = await payLoan(database.client, inputFor(paying, loanId), env);
  if (!outcome.ok) throw new Error(outcome.error);
  await store(database, outcome.value.statements);
}

/** Another tab edits the Loan to 5 Installments, which replaces those that wait. */
async function edit(database: Database, at: number) {
  const current = await getLoan(database.client, LOAN);
  if (current === null) throw new Error('fixture');
  const loan = { ...current.loan, installmentCount: 5 };
  const rows = await readLoanRows(database.client, LOAN);
  await store(
    database,
    saveLoanStatements({ current, loan, startOn: START, rows }, 'edit', nextId, utcMillis(at)),
  );
}

const change = (database: Database, sql: string) => store(database, [{ sql }]);
const PAYMENT = `loan_id = '${LOAN}' AND kind = 'loan-payment' AND status = 'posted'`;

type Meanwhile = (database: Database, old: EntryId) => Promise<unknown>;

/** What happened to the Installment, and what a press on it then comes to. */
const CASES: readonly (readonly [string, 'already' | 'not-recorded', Meanwhile])[] = [
  ['an edit replaced it', 'not-recorded', (db) => edit(db, LATER)],
  [
    'an edit replaced it after a payment of another Installment',
    'not-recorded',
    async (db) => {
      const [, second] = await readWaitingEntries(db.client, LOAN);
      await pay(db, second?.id ?? null, LATER);
      await edit(db, LATER + 1);
    },
  ],
  [
    'an edit replaced it in the millisecond another Loan was paid',
    'not-recorded',
    async (db) => {
      await pay(db, null, LATER, OTHER);
      await edit(db, LATER);
    },
  ],
  ['it was paid', 'already', (db, old) => pay(db, old, LATER)],
  [
    'it was paid, and an edit replaced the others',
    'already',
    async (db, old) => {
      await pay(db, old, LATER);
      await edit(db, LATER + 1);
    },
  ],
  [
    'it was paid, and the payment was edited later',
    'already',
    async (db, old) => {
      await pay(db, old, LATER);
      await change(db, `UPDATE entries SET updated_at = updated_at + 50 WHERE ${PAYMENT}`);
    },
  ],
  ['it was paid with the clock set back', 'not-recorded', (db, old) => pay(db, old, BEHIND)],
  [
    'it was paid, and the payment was deleted since',
    'not-recorded',
    async (db, old) => {
      await pay(db, old, LATER);
      await change(db, `DELETE FROM entries WHERE ${PAYMENT}`);
    },
  ],
];

const stored = ({ client }: Database) => client.query('SELECT * FROM entries ORDER BY id', []);

/** Runs `meanwhile` right after the first plan has read, so its write is held back. */
function afterTheRead({ client }: Database, meanwhile: () => Promise<unknown>) {
  const query = client.query.bind(client);
  let done = false;
  vi.spyOn(client, 'query').mockImplementation(async (sql, params) => {
    const rows = await query(sql, params);
    if (!done && sql.includes('FROM accounts')) {
      done = true;
      await meanwhile();
    }
    return rows;
  });
  return () => done;
}

describe.each(CASES)('A payment of an Installment that is gone: %s', (_, says, meanwhile) => {
  const press = async (database: Database, old: EntryId) => {
    const { result } = renderHook(() => usePayLoan(), { wrapper: wrapperFor(database) });
    const outcome = await act(() => result.current.mutateAsync({ ...inputFor(old), exact: true }));
    if (outcome.kind === 'refused') return outcome.reason;
    return outcome.undo.created.length === 0 ? 'already' : 'paid';
  };

  it('Pay now, found at the read', async () => {
    const { database, old } = await open();
    await meanwhile(database, old);
    const before = await stored(database);
    expect(await press(database, old)).toBe(says);
    expect(await stored(database)).toEqual(before);
  });

  it('Pay now, found at the write', async () => {
    const { database, old } = await open();
    let before: unknown;
    const ran = afterTheRead(database, async () => {
      await meanwhile(database, old);
      before = await stored(database);
    });
    expect(await press(database, old)).toBe(says);
    expect(ran()).toBe(true);
    expect(await stored(database)).toEqual(before);
  });

  it('Pay all due, at the read and at the write: said once, and not counted as refused', async () => {
    for (const late of [false, true]) {
      const { database, old } = await open();
      let before: unknown;
      const change = async () => {
        await meanwhile(database, old);
        before = await stored(database);
      };
      if (late) afterTheRead(database, change);
      else await change();
      const heard: unknown[] = [];
      const end = await payInstallment(database, inputFor(old), (why) => heard.push(why));
      expect(end).toBeNull();
      expect(heard).toEqual([says === 'already' ? null : says]);
      expect(await stored(database)).toEqual(before);
    }
  });

  it('Auto-pay stays quiet and counts nothing', async () => {
    const { database, old } = await open();
    await meanwhile(database, old);
    const before = await stored(database);
    const auto = { ...inputFor(old), onlyAsRead: { dueOn: date('2027-01-10') } };
    expect(await payInstallment(database, auto)).toBeNull();
    expect(await stored(database)).toEqual(before);
  });
});
