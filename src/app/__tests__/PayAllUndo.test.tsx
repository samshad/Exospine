/** The Undo of Pay all due when one of its writes goes wrong: the others are still taken back. */
import type { Statement } from '@/db';
import { entrySeed, failReads, UNDO_CHECK } from '@/db/testing';
import { HOME_BOOK_ID } from '@/domain';
import { LOAN_UNCHECKED_TEXT } from '@/domain/loans/loan-pay-text';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { installmentLoanSeed, rentBill } from './helpers/installment-seed';
import { openPayment } from './helpers/payment-app';
import type { Storage } from './helpers/payment-faults';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

/** Two Loans with one Installment due each, and a bill: three payments, taken back l2, l1, bill. */
const THREE = [
  ...installmentLoanSeed('l2', HOME_BOOK_ID, 'j'),
  ...entrySeed([rentBill()]),
] satisfies Statement[];
/** The next Installment of the first Loan is due too, so that Loan is paid twice. */
const NEXT_DUE: Statement = {
  sql: "UPDATE entries SET due_on = '2026-12-08', occurred_on = '2026-12-08' WHERE id = 'i3'",
};

/** Refuses the writes that `refuses` picks, counted from 1, until storage is mended. */
function refuseWrites({ writes }: Storage, refuses: (nth: number) => boolean) {
  const works = writes.transaction.bind(writes);
  let seen = 0;
  writes.transaction = (statements) => {
    seen += 1;
    return refuses(seen) ? Promise.reject(new Error('disk busy')) : works(statements);
  };
  return () => {
    writes.transaction = works;
  };
}

async function open(more: readonly Statement[]) {
  const app = await openPayment('Pay all due', more);
  const read = <Row extends Record<string, string | number>>(sql: string) =>
    app.storage.writes.query<Row>(sql);
  /** How many Installments and bills are paid. */
  const paid = async () =>
    (await read("SELECT id FROM entries WHERE status = 'posted' AND kind != 'loan-principal'"))
      .length;
  /** The first Loan: what was paid, what still waits, and their sum. */
  const loan = async () => {
    const rows = await read<{ status: string; n: number; total: number }>(
      `SELECT status, COUNT(*) AS n, SUM(amount) AS total FROM entries
       WHERE loan_id = 'l1' AND kind = 'loan-payment' GROUP BY status ORDER BY status`,
    );
    return rows.map(({ status, n, total }) => `${status} ${String(n)}: ${String(total)}`);
  };
  const undo = async () => {
    app.forget();
    act(() => {
      screen.getByRole('button', { name: 'Undo' }).click();
    });
    await app.settle(400);
  };
  const retry = async () => {
    await app.retry();
    await app.settle(400);
  };
  const waiting = () => screen.queryAllByRole('button', { name: 'Pay now' }).length;
  return { ...app, paid, loan, undo, retry, waiting };
}

it.each([0, 1, 2, 3])('write %i of the Undo is refused once: all is undone', async (nth) => {
  const app = await open(THREE);
  const before = app.waiting();
  await app.press();
  await app.settle(400);
  expect(await app.paid()).toBe(3);
  refuseWrites(app.storage, (n) => n === nth);
  await app.undo();
  // The next write saves a kept one too, so only the last can still be paid here.
  expect(await app.paid()).toBe(nth === 3 ? 1 : 0);
  expect(app.said().filter((text) => text.startsWith('Undid'))).toEqual([
    nth === 0 ? 'Undid 3.' : 'Undid 2. 1 is still being saved.',
  ]);
  await app.retry();
  expect(await app.paid()).toBe(0);
  expect(screen.queryByText(/not saved\. Retrying/)).toBeNull();
  expect(app.waiting()).toBe(before);
});

it('storage stays broken from write 2 of the Undo on: says what is still being saved', async () => {
  const app = await open(THREE);
  const before = app.waiting();
  await app.press();
  await app.settle(400);
  const mend = refuseWrites(app.storage, (n) => n >= 2);
  await app.undo();
  expect(await app.paid()).toBe(2);
  expect(app.said()).toContain('Undid 1. 2 are still being saved.');
  mend();
  await app.retry();
  expect(await app.paid()).toBe(0);
  expect(app.waiting()).toBe(before);
});

it.each([
  [1, 'Undid 2. 1 stays paid.', 1],
  [2, "Couldn't undo. It stays paid.", 2],
])('%i Undo fails for good', async (times, text, left) => {
  const app = await open(times === 1 ? THREE : THREE.slice(0, -1));
  await app.press();
  await app.settle(400);
  // The read before the write: nothing was sent, so nothing is kept.
  failReads(app.storage.reads, 'SELECT id, updated_at', times);
  await app.undo();
  expect(await app.paid()).toBe(left);
  expect(app.said()).toEqual([text]);
});

it('one Undo cannot be checked: it is in no count, and that is said in front', async () => {
  const app = await open(THREE);
  await app.press();
  await app.settle(400);
  failReads(app.storage.reads, UNDO_CHECK, 3);
  await app.undo();
  // The check is read again twice, with a pause before each.
  await waitFor(
    () => {
      expect(app.said()).toEqual(['Undid 2.', LOAN_UNCHECKED_TEXT]);
    },
    { timeout: 4000 },
  );
  expect(await app.paid()).toBe(0);
});

it('one Undo cannot be checked and the other fails: does not say that nothing was undone', async () => {
  const app = await open(THREE.slice(0, -1));
  await app.press();
  await app.settle(400);
  failReads(app.storage.reads, UNDO_CHECK, 3);
  failReads(app.storage.reads, 'SELECT id, updated_at', 1, 1);
  await app.undo();
  await waitFor(
    () => {
      expect(app.said()).toEqual(['Undid 0. 1 stays paid.', LOAN_UNCHECKED_TEXT]);
    },
    { timeout: 4000 },
  );
  expect(await app.paid()).toBe(1);
});

it.each([
  ['done', 1, 0, 'Undid 1. 1 is still being saved.'],
  ['kept too', 9, 0, 'Undid 0. 2 are still being saved.'],
  ['failed', 9, 1, 'Undid 0. 1 is still being saved. 1 stays paid.'],
])(
  'two payments of one Loan, the Undo of the later one is kept, the earlier one is %s',
  async (_what, refused, failed, text) => {
    const app = await open([NEXT_DUE]);
    expect(await app.loan()).toEqual(['scheduled 4: 100000']);
    await app.press();
    await app.settle(400);
    expect(await app.loan()).toEqual(['posted 2: 50000', 'scheduled 2: 50000']);
    const mend = refuseWrites(app.storage, (n) => n <= refused);
    failReads(app.storage.reads, 'SELECT id, updated_at', failed, 1);
    await app.undo();
    expect(app.said()).toContain(text);
    mend();
    await app.retry();
    expect(await app.loan()).toEqual(
      failed === 1 ? ['posted 1: 25000', 'scheduled 3: 75000'] : ['scheduled 4: 100000'],
    );
  },
);

it.each([
  ['is still broken', 'Undid 0. 1 is still being saved.'],
  ['works again', 'Undid 1.'],
])('Undo beside a kept payment of the same Loan, storage %s', async (when, text) => {
  const app = await open([NEXT_DUE]);
  const mend = refuseWrites(app.storage, (n) => n >= 2);
  await app.press();
  await app.settle(400);
  expect(await app.loan()).toEqual(['posted 1: 25000', 'scheduled 3: 75000']);
  if (when === 'works again') mend();
  await app.undo();
  expect(app.said()).toContain(text);
  mend();
  await app.retry();
  // The first is taken back and the kept one is paid.
  expect(await app.loan()).toEqual(['posted 1: 25000', 'scheduled 3: 75000']);
  const left = await app.storage.writes.query(
    "SELECT id FROM entries WHERE status = 'scheduled' ORDER BY id",
  );
  expect(left).toEqual([{ id: 'i2' }, { id: 'i4' }, { id: 'i5' }]);
  expect(screen.queryByText(/not saved\. Retrying/)).toBeNull();
});
