/** Deleting "lend more" rows and the Undo, in the Loans people really have (#663, L177). */
import type { Entry, Loan } from '@/domain';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useLoan, useLoanEditorRows } from '../hooks/use-loans';
import { getLoan } from '../repositories/loans-repository';
import { accountStatement } from '../testing/account-fixture';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { loanRow } from '../testing/loan-fixture';
import { beatenRows, bulk, single, undo } from './delete-trim-setup';
import { LOAN } from './loan-action-setup';
import { account, ON_ACCOUNT, other, respread, waitingRows } from './undo-close-setup';
import { lent, type LoanApp, openLoanApp, paid } from './undo-loan-setup';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-19T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

const more = lent('more', 50000);
const more2 = lent('more-2', 30000);
const forgiven = loanRow('forgiven', LOAN, 'loan-forgiveness', 10000);

const open = async (rows: readonly Entry[], loan: Partial<Loan> = {}) => {
  const app = await openLoanApp(rows, { ...ON_ACCOUNT, ...loan });
  await app.storage.transaction([accountStatement(account), accountStatement(other)]);
  if (loan.direction === 'borrowed') {
    await app.storage.transaction([
      { sql: `UPDATE entries SET direction = 'inflow' WHERE id = 'start'` },
    ]);
  }
  await respread(app);
  return app;
};
/** Every stored column of every Entry but the stamp that each write moves on. */
const stored = async (app: LoanApp) =>
  (await app.storage.query('SELECT * FROM entries ORDER BY id')).map((row) => ({
    ...row,
    updated_at: 0,
  }));
const state = async (app: LoanApp) => ({
  left: (await getLoan(app.storage, LOAN))?.remaining,
  waiting: (await waitingRows(app)).map((row) => row.amount),
});

interface Case {
  readonly rows: readonly Entry[];
  readonly loan?: Partial<Loan>;
  readonly remove: readonly Entry[];
  readonly bin: readonly string[];
  readonly left: number;
  readonly waiting: readonly number[];
}
const coffee = testEntry({ id: 'coffee' as Entry['id'] });
const transfer = testTransfer('move', account.id, other.id);

describe('the plan after the delete, and all of it back after the Undo', () => {
  it.each<[string, Case]>([
    [
      'two "lend more" rows in one delete',
      {
        rows: [more, more2],
        remove: [more, more2],
        bin: ['more', 'more-2'],
        left: 100000,
        waiting: [45000, 45000, 10000],
      },
    ],
    [
      'a Transfer and an ordinary Entry beside it',
      {
        rows: [more, coffee, ...transfer],
        remove: [more, coffee, ...transfer],
        bin: ['coffee', 'more', 'move'],
        left: 100000,
        waiting: [37500, 37500, 25000],
      },
    ],
    [
      'a Loan with payments and a forgiveness',
      {
        rows: [more, paid('p-1', 15000), paid('p-2', 5000), forgiven],
        remove: [more],
        bin: ['more'],
        left: 70000,
        waiting: [60000, 10000],
      },
    ],
    [
      'a borrowed Loan',
      {
        rows: [{ ...more, direction: 'inflow' }, paid('p-1', 30000, { direction: 'outflow' })],
        loan: { direction: 'borrowed' },
        remove: [{ ...more, direction: 'inflow' }],
        bin: ['more'],
        left: 70000,
        waiting: [40000, 30000],
      },
    ],
    [
      'Installments that were only changed',
      {
        rows: [lent('more', 10000)],
        remove: [lent('more', 10000)],
        bin: ['more'],
        left: 100000,
        waiting: [27500, 27500, 27500, 17500],
      },
    ],
    [
      'Installments that were only removed',
      {
        rows: [more],
        loan: { installmentCount: 3 },
        remove: [more],
        bin: ['more'],
        left: 100000,
        waiting: [50000, 50000],
      },
    ],
  ])('%s', async (_, { rows, loan, remove, bin, left, waiting }) => {
    const app = await open(rows, loan);
    const before = await stored(app);
    const groupId = await bulk(app, ...remove);
    expect(await state(app)).toEqual({ left, waiting });
    // The trimmed Installments are part of the plan, not something the person deleted.
    expect(await app.bin()).toEqual(bin);
    await undo(app, groupId);
    expect(await stored(app)).toEqual(before);
    expect(await app.bin()).toEqual([]);
    expect(await beatenRows(app)).toEqual([]);
  });
});

it('trims nothing for a row that is already gone', async () => {
  const app = await open([more]);
  await app.remove(more);
  const plan = await waitingRows(app);
  await single(app, more);
  await expect(bulk(app, more)).rejects.toThrow('Nothing was deleted');
  expect(await waitingRows(app)).toEqual(plan);
});

it.each([
  ['in the order of the deletes', false],
  ['the last one first', true],
])('two deletes and two Undos, %s: both rows are back, never too much waits', async (_, last) => {
  const app = await open([more, more2]);
  const planned = await waitingRows(app);
  const groups = [await single(app, more), await single(app, more2)];
  expect(await state(app)).toEqual({ left: 100000, waiting: [45000, 45000, 10000] });
  for (const groupId of last ? groups.reverse() : groups) await undo(app, groupId);
  const { left, waiting } = await state(app);
  expect(left).toBe(180000);
  expect(waiting.reduce((sum, amount) => sum + amount, 0)).toBeLessThanOrEqual(180000);
  expect(await app.entries()).toEqual(expect.arrayContaining(['more', 'more-2', 'start']));
  const known = new Set(planned.map((row) => row.id));
  expect((await waitingRows(app)).filter((row) => !known.has(row.id))).toEqual([]);
  expect(await app.bin()).toEqual([]);
  expect(await beatenRows(app)).toEqual([]);
});

it('shows what is left and what waits anew after the delete and the Undo, without a reload', async () => {
  const app = await open([more]);
  const { result } = renderHook(() => ({ loan: useLoan(LOAN), rows: useLoanEditorRows(LOAN) }), {
    wrapper: app.wrapper,
  });
  const shown = () => ({
    left: result.current.loan.data?.remaining,
    waiting: result.current.rows.data?.waiting.map((row) => row.amount),
  });
  const whole = { left: 150000, waiting: [37500, 37500, 37500, 37500] };
  await waitFor(() => {
    expect(shown()).toEqual(whole);
  });
  const groupId = await single(app, more);
  await waitFor(() => {
    expect(shown()).toEqual({ left: 100000, waiting: [37500, 37500, 25000] });
  });
  await undo(app, groupId);
  await waitFor(() => {
    expect(shown()).toEqual(whole);
  });
});
