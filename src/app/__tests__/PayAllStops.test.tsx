/** Pay all due that wrote something and then stops: what is stored, said and offered. */
import type { Statement } from '@/db';
import { entrySeed, failReads } from '@/db/testing';
import { HOME_BOOK_ID } from '@/domain';
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  installmentLoanSeed,
  overdrawnInstallmentSeed,
  rentBill,
} from './helpers/installment-seed';
import { openPayment, type Way } from './helpers/payment-app';
import type { Storage } from './helpers/payment-faults';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const KEPT = ['Could not save your changes. Retrying…', '1 change not saved. Retrying…'];
/** A second Loan with its first Installment (j2) due on the same day as i2. */
const SECOND = installmentLoanSeed('l2', HOME_BOOK_ID, 'j');
/** Its next one (j3) is due too. */
const THIRD: Statement = {
  sql: "UPDATE entries SET due_on = '2026-12-08', occurred_on = '2026-12-08' WHERE id = 'j3'",
};

/** Only a run reads the Books again: first for its plan, then after each pass. */
const failReadAfterPass = ({ reads }: Storage) => {
  failReads(reads, 'is_default, is_archived', 1, 1);
  return vi.spyOn(reads, 'query');
};
/** How many reads the spy saw rejected. */
const rejected = (read: ReturnType<typeof failReadAfterPass>) =>
  read.mock.settledResults.filter(({ type }) => type === 'rejected').length;

/** Refuses each payment after the first `spared`. */
function keepPayments({ writes }: Storage, spared: number) {
  const works = writes.transaction.bind(writes);
  let seen = 0;
  writes.transaction = (statements) => {
    if (statements.some(({ sql }) => sql.includes('INSERT INTO entries'))) seen += 1;
    return seen > spared ? Promise.reject(new Error('disk busy')) : works(statements);
  };
  return () => {
    writes.transaction = works;
  };
}

async function open(way: Way, more: readonly Statement[] = []) {
  const app = await openPayment(way, more);
  /** Ids of the paid Installments and bills. */
  const paid = async () =>
    (
      await app.storage.writes.query<{ id: string }>(
        `SELECT id FROM entries WHERE status = 'posted' AND kind != 'loan-principal'
         AND id NOT IN ('i1', 'j1', 'p2') ORDER BY id`,
      )
    ).length;
  const undo = () => screen.queryAllByRole('button', { name: 'Undo' });
  /** The due rows on the screen, by their date. */
  const shown = (date: string) =>
    screen
      .queryAllByRole('button', { name: 'Pay now' })
      .filter((one) => one.closest('li')?.textContent.includes(date)).length;
  return { ...app, paid, undo, shown };
}

it('one due Installment, the read after it fails: paid, with Undo, and the list is read again', async () => {
  const { storage, press, said, settle, paid, undo, shown } = await open('Pay all due');
  const read = failReadAfterPass(storage);
  await press();
  await settle();
  expect(rejected(read)).toBe(1);
  expect(await paid()).toBe(1);
  expect(said()).toEqual(['Paid 1 entry.']);
  expect(shown('Dec 5')).toBe(0);
  act(() => {
    undo()[0]?.click();
  });
  await settle();
  expect(await paid()).toBe(0);
});

it('two Loans, the read after the first pass fails with more left: says to check', async () => {
  const app = await open('Pay all due', [...SECOND, THIRD]);
  failReadAfterPass(app.storage);
  await app.press();
  await app.settle();
  expect(await app.paid()).toBe(2);
  expect(app.said()).toEqual(['Paid 2 entries. Stopped early. Check what is still due.']);
  expect(app.undo()).toHaveLength(1);
  expect([app.shown('Dec 5'), app.shown('Dec 8')]).toEqual([0, 1]);
});

it.each([
  ['nothing else', [], 'Paid 1 entry. 1 more is still being saved.'],
  ['others', [THIRD], 'Paid 1 entry. 1 more is still being saved. Check what is still due.'],
])('the second payment is kept with %s left: each is paid once', async (_what, more, text) => {
  const app = await open('Pay all due', [...SECOND, ...more]);
  const mend = keepPayments(app.storage, 1);
  await app.press();
  await app.settle();
  expect(await app.paid()).toBe(1);
  expect([...app.said()].sort()).toEqual([...KEPT, text].sort());
  expect(app.undo()).toHaveLength(1);
  expect(app.shown('Dec 5')).toBe(1);
  mend();
  await app.retry();
  await app.settle();
  expect(await app.paid()).toBe(2);
  expect(app.shown('Dec 5')).toBe(0);
  await app.press();
  await app.settle();
  expect(await app.paid()).toBe(2 + more.length);
});

it('the bill is written, then the first Installment payment is kept', async () => {
  const app = await open('Pay all due', entrySeed([rentBill()]));
  const mend = keepPayments(app.storage, 0);
  await app.press();
  await app.settle();
  expect(await app.paid()).toBe(1);
  expect([...app.said()].sort()).toEqual(
    [...KEPT, 'Paid 1 entry. 1 more is still being saved.'].sort(),
  );
  expect(app.undo()).toHaveLength(1);
  mend();
  await app.retry();
  await app.settle();
  expect(await app.paid()).toBe(2);
});

it('a refused Installment is not left to try when the read after it fails', async () => {
  const app = await open('Pay all due', overdrawnInstallmentSeed());
  const read = failReadAfterPass(app.storage);
  await app.press();
  await app.settle();
  expect(rejected(read)).toBe(1);
  expect(await app.paid()).toBe(2);
  expect(app.said()).toEqual(['Paid 2 entries. 1 could not be paid.']);
});

it.each([
  ['a failed read', failReadAfterPass, []],
  ['a kept payment', (storage: Storage) => keepPayments(storage, 1), KEPT],
])('Auto-pay reads the lists again after %s, without a word', async (_what, fault, banner) => {
  const app = await open('Auto-pay', SECOND);
  fault(app.storage);
  expect(app.shown('Dec 5')).toBe(2);
  await app.press();
  await app.settle();
  expect(app.said()).toEqual(banner);
  expect(app.shown('Dec 5')).toBe(2 - (await app.paid()));
  expect(await app.paid()).toBe(banner.length > 0 ? 1 : 2);
});
