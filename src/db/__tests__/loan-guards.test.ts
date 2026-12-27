// @vitest-environment node
import { type EntryId, type LoanUndo, utcMillis } from '@/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import {
  type LoanActionDone,
  payLoan,
  type PayLoanInput,
  readWaitingEntries,
} from '../repositories/loan-actions-repository';
import { undoLanded, undoLoanAction } from '../repositories/loan-undo-repository';
import { date, envAt, LOAN, openLoan, TODAY } from './loan-action-setup';

let client: DbClient;
beforeEach(async () => {
  client = await openLoan();
});
afterEach(async () => {
  await client.close();
});

const all = () =>
  client.query('SELECT id, status, amount, updated_at FROM entries ORDER BY occurred_on, id');
const write = (statements: readonly Statement[]) => client.transaction([...statements]);

/** A payment planned now, not written: on no Installment unless `more` names one. */
async function plan(
  amount: number,
  at: number,
  more: Partial<PayLoanInput> = {},
): Promise<LoanActionDone> {
  const input = {
    loanId: LOAN,
    seen: null,
    amount,
    date: TODAY,
    today: TODAY,
    accountId: null,
    paying: null,
  };
  const done = await payLoan(client, { ...input, ...more }, envAt(at, `g${String(at)}`));
  if (!done.ok) throw new Error(done.error);
  return done.value;
}

async function planUndo(record: LoanUndo, at: number, group = `u${String(at)}`) {
  const done = await undoLoanAction(client, record, group, utcMillis(at));
  if (!done.ok) throw new Error(done.error);
  return done.value;
}

async function firstWaiting(): Promise<EntryId> {
  const [first] = await readWaitingEntries(client, LOAN);
  if (first === undefined) throw new Error('fixture');
  return first.id;
}

describe('a payment is written only while its Loan is as it was read', () => {
  it('writes nothing of the second of two payments planned on the same Loan', async () => {
    const one = await plan(30000, 10);
    const two = await plan(40000, 11);
    await write(one.statements);
    const after = await all();
    await write(two.statements);
    expect(await all()).toEqual(after);
  });

  it('writes nothing once the Loan was edited, and is written when planned again', async () => {
    const kept = await plan(30000, 10);
    await write([{ sql: "UPDATE loans SET name = 'New name', updated_at = updated_at + 1" }]);
    const before = await all();
    await write(kept.statements);
    expect(await all()).toEqual(before);
    await write((await plan(30000, 11)).statements);
    expect(await all()).not.toEqual(before);
  });

  it('changes nothing when it is sent again after it was written, also after its Undo', async () => {
    const paid = await plan(30000, 10);
    await write(paid.statements);
    const after = await all();
    await write(paid.statements);
    expect(await all()).toEqual(after);
    await write(await planUndo(paid.undo, 20));
    const undone = await all();
    await write(paid.statements);
    expect(await all()).toEqual(undone);
  });

  it('is still written on a Loan of an archived Book', async () => {
    await write([{ sql: 'UPDATE books SET is_archived = 1' }]);
    const before = await all();
    await write((await plan(30000, 10)).statements);
    expect(await all()).not.toEqual(before);
  });

  it('finds the Entries it was planned on by id', async () => {
    const paid = await plan(30000, 10, { paying: await firstWaiting(), exact: true });
    const found: string[] = [];
    for (const { sql, params } of paid.statements) {
      const steps = await client.query<{ detail: string }>(`EXPLAIN QUERY PLAN ${sql}`, params);
      // `e` is the name `asRead` gives them; what looks by `loan_id` has no such name.
      found.push(...steps.map(({ detail }) => detail).filter((step) => /^\w+ e\b/.test(step)));
    }
    expect(found).toEqual([expect.stringMatching(/^SEARCH e USING .*\(id=\?\)$/)]);
  });
});

describe('an Installment whose amount changed after it was read', () => {
  it('is left due by Auto-pay, and paid with what the person said by a pressed payment', async () => {
    const paying = await firstWaiting();
    await write([
      {
        sql: 'UPDATE entries SET amount = 20000, updated_at = updated_at + 1 WHERE id = ?',
        params: [paying],
      },
    ]);
    const exact = { paying, exact: true };
    const auto = { ...exact, onlyAsRead: { dueOn: date('2027-01-10') } };
    expect((await plan(25000, 10, auto)).statements).toEqual([]);
    expect((await plan(20000, 10, auto)).created).toHaveLength(1);
    expect((await plan(25000, 10, exact)).created.map((row) => row.amount)).toEqual([25000]);
  });
});

describe('an Installment whose day changed after it was read', () => {
  const asRead = { onlyAsRead: { dueOn: date('2027-01-10') } };

  it('is left by Auto-pay, and paid by a pressed payment, which asks no day', async () => {
    const paying = await firstWaiting();
    await write([
      {
        sql: "UPDATE entries SET due_on = '2027-01-12' WHERE id = ?",
        params: [paying],
      },
    ]);
    const exact = { paying, exact: true };
    expect((await plan(25000, 10, { ...exact, ...asRead })).statements).toEqual([]);
    // Mark paid and Pay all due.
    expect((await plan(25000, 10, exact)).created).toHaveLength(1);
  });

  it('is paid by Auto-pay on its own date when it has no stored Due date', async () => {
    const paying = await firstWaiting();
    await write([{ sql: 'UPDATE entries SET due_on = NULL WHERE id = ?', params: [paying] }]);
    const done = await plan(25000, 10, { paying, exact: true, ...asRead });
    expect(done.created).toHaveLength(1);
  });
});

describe('an Undo is written whole or not at all', () => {
  it('changes nothing when another payment moved an Installment it puts back', async () => {
    const paid = await plan(30000, 10);
    await write(paid.statements);
    const kept = await planUndo(paid.undo, 20);
    await write((await plan(10000, 30)).statements);
    const before = await all();
    await write(kept);
    expect(await all()).toEqual(before);
  });

  it('changes nothing when the Loan was deleted meanwhile: the payment stays as it is', async () => {
    const paid = await plan(30000, 10);
    await write(paid.statements);
    const kept = await planUndo(paid.undo, 20, 'mine');
    await write([{ sql: 'DELETE FROM loans' }]);
    const before = await all();
    await write(kept);
    expect(await all()).toEqual(before);
    expect(await undoLanded(client, paid.undo, 'mine')).toBe(false);
  });

  it('takes the second payment back too after Pay, Undo, Pay again', async () => {
    const opened = await client.query('SELECT id, amount FROM entries ORDER BY id');
    const first = await plan(100000, 10);
    await write(first.statements);
    const undoOfFirst = await planUndo(first.undo, 20);
    await write(undoOfFirst);
    const second = await plan(100000, 30);
    await write(second.statements);
    const settled = await all();
    // The first Undo sent once more must not bring the Installments of the second payment back.
    await write(undoOfFirst);
    expect(await all()).toEqual(settled);
    await write(await planUndo(second.undo, 40));
    expect(await client.query('SELECT id, amount FROM entries ORDER BY id')).toEqual(opened);
  });

  it('is told apart from another Undo by its own group', async () => {
    const paid = await plan(30000, 10);
    await write(paid.statements);
    await write(await planUndo(paid.undo, 20, 'mine'));
    expect(await undoLanded(client, paid.undo, 'mine')).toBe(true);
    expect(await undoLanded(client, paid.undo, 'other')).toBe(false);
  });

  it('refuses a record without a row it made', async () => {
    const empty = { created: [], changed: [], before: [], removed: [] };
    expect(await undoLoanAction(client, empty, 'u', utcMillis(20))).toEqual({
      ok: false,
      error: 'changed',
    });
  });

  it('never reads every Entry: each statement finds its Entries by id', async () => {
    const paid = await plan(60000, 10);
    await write(paid.statements);
    for (const { sql, params } of await planUndo(paid.undo, 20)) {
      const steps = await client.query<{ detail: string }>(`EXPLAIN QUERY PLAN ${sql}`, params);
      expect(
        steps.filter(({ detail }) => /^SCAN (entries|e|delete_markers)\b/.test(detail)),
      ).toEqual([]);
    }
  });
});
