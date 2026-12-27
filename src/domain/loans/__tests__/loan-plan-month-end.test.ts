/** A plan that goes on from a short month keeps the day of its First due date (#690, line 2). */
import { describe, expect, it } from 'vitest';

import { splitInstallments, type Installment } from '../installment-split';
import type { Loan } from '../loan';
import { planRestore } from '../loan-archive';
import {
  editedInstallments,
  loanSplitInput,
  planLoanEdit,
  planRespreadFor,
  type LoanSums,
} from '../loan-edit-plan';
import { day, loan, m, waiting } from './loan-fixtures';

const texts = (rows: readonly Installment[] | null) =>
  rows?.map((row) => `${row.dueOn} ${String(row.amount)}`) ?? null;

const plan = (firstDue: string, installmentCount: number, over: Partial<Loan> = {}) =>
  loan({
    planKind: 'installments',
    installmentCount,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: day(firstDue),
    ...over,
  });

const rowsOn = (dates: readonly string[]) =>
  dates.map((due, i) => waiting(`w${String(i)}`, due, 1));

/** Respread of `left` with one payment made, unless `done` says another number. */
function respread(
  stored: Loan,
  dates: readonly string[],
  left: number,
  { done = 1, firstOn }: { readonly done?: number; readonly firstOn?: string } = {},
) {
  const current = { loan: stored, remaining: m(left), paymentsMade: done };
  const from = firstOn === undefined ? undefined : day(firstOn);
  const result = planRespreadFor(current, rowsOn(dates), from);
  if (!result.ok) throw new Error(result.error);
  return texts(result.value.created);
}

const FROM_FEBRUARY = ['2026-02-28', '2026-03-28', '2026-04-28', '2026-05-28'];

describe('Respread from a short month', () => {
  it('goes back to the 31st after 28 February', () => {
    expect(respread(plan('2026-01-31', 5), FROM_FEBRUARY, 40001)).toEqual([
      '2026-02-28 10000',
      '2026-03-31 10000',
      '2026-04-30 10000',
      '2026-05-31 10001',
    ]);
  });

  it('goes on from 30 April to 31 May when none waits', () => {
    expect(respread(plan('2026-01-31', 6), [], 30001, { done: 3 })).toEqual([
      '2026-04-30 10000',
      '2026-05-31 10000',
      '2026-06-30 10001',
    ]);
  });

  it('gives the same plan when a caller hands it 28 February', () => {
    const stored = plan('2026-01-31', 4);
    expect(respread(stored, [], 30001, { firstOn: '2026-02-28' })).toEqual([
      '2026-02-28 10000',
      '2026-03-31 10000',
      '2026-04-30 10001',
    ]);
  });

  it('goes back to the 31st after 29 February of a leap year', () => {
    const dates = ['2028-02-29', '2028-03-31', '2028-04-30'];
    expect(respread(plan('2028-01-31', 4), dates, 30001)).toEqual([
      '2028-02-29 10000',
      '2028-03-31 10000',
      '2028-04-30 10001',
    ]);
  });

  it('goes back to the 30th after 28 February', () => {
    expect(respread(plan('2026-01-30', 3), ['2026-02-28', '2026-03-30'], 20000)).toEqual([
      '2026-02-28 10000',
      '2026-03-30 10000',
    ]);
  });

  it('goes back to 29 February in the next leap year on a yearly plan', () => {
    const dates = ['2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29'];
    const yearly = plan('2024-02-29', 5, { intervalUnit: 'yearly' });
    expect(respread(yearly, dates, 40001)).toEqual([
      '2025-02-28 10000',
      '2026-02-28 10000',
      '2027-02-28 10000',
      '2028-02-29 10001',
    ]);
  });
});

describe('Respread that keeps the day it starts on', () => {
  it.each([
    [
      'moved to 15 March',
      plan('2026-01-31', 3),
      ['2026-03-15', '2026-03-31'],
      ['2026-03-15 10000', '2026-04-15 10000'],
    ],
    [
      'already slipped to 28 March',
      plan('2026-01-31', 4),
      ['2026-03-28', '2026-04-28'],
      ['2026-03-28 10000', '2026-04-28 10000'],
    ],
    [
      'moved to 28 February, first due on the 15th',
      plan('2026-01-15', 3),
      ['2026-02-28', '2026-03-15'],
      ['2026-02-28 10000', '2026-03-28 10000'],
    ],
    [
      'on 28 February of a leap year, which is not its last day',
      plan('2028-01-31', 3),
      ['2028-02-28', '2028-03-31'],
      ['2028-02-28 10000', '2028-03-28 10000'],
    ],
    [
      'weekly over 28 February',
      plan('2026-01-31', 6, { intervalUnit: 'weekly' }),
      ['2026-02-28', '2026-03-07'],
      ['2026-02-28 10000', '2026-03-07 10000'],
    ],
  ])('%s', (_name, stored, dates, want) => {
    expect(respread(stored, dates, 20000)).toEqual(want);
  });
});

describe('a Loan edit from a short month', () => {
  /** An edit of the amount alone: the rows of the save and those of the preview. */
  function edited(stored: Loan, dates: readonly string[], done: number, to: number) {
    const sums: LoanSums = {
      loan: stored,
      started: stored.principal,
      paid: done * 10000,
      forgiven: 0,
      paymentsMade: done,
      otherRows: done,
    };
    const next = { ...stored, principal: m(to) };
    const rows = rowsOn(dates);
    const change = { from: stored.principal, to: next.principal };
    return {
      save: texts(planLoanEdit(sums, next, rows, change)),
      preview: texts(editedInstallments(sums, next, rows)),
    };
  }

  it('goes back to the 31st after 28 February, in the save and in the preview', () => {
    const want = ['2026-02-28 11000', '2026-03-31 11000', '2026-04-30 11000', '2026-05-31 11001'];
    const stored = plan('2026-01-31', 5, { principal: m(50000) });
    expect(edited(stored, FROM_FEBRUARY, 1, 54001)).toEqual({ save: want, preview: want });
  });

  it('goes on from 30 April to 31 May when none waits, in the save and in the preview', () => {
    const want = ['2026-04-30 11000', '2026-05-31 11000', '2026-06-30 11001'];
    const stored = plan('2026-01-31', 6, { principal: m(60000) });
    expect(edited(stored, [], 3, 63001)).toEqual({ save: want, preview: want });
  });
});

describe('a Loan edit that moves the First due date to 28 February', () => {
  it('keeps the 28th: the new First due date counts, not the 31st it had', () => {
    const stored = plan('2026-01-31', 3, { principal: m(30001) });
    const sums: LoanSums = {
      loan: stored,
      started: stored.principal,
      paid: 0,
      forgiven: 0,
      paymentsMade: 0,
      otherRows: 0,
    };
    const next = { ...stored, firstDueDate: day('2026-02-28') };
    const rows = rowsOn(['2026-01-31', '2026-02-28', '2026-03-31']);
    const want = ['2026-02-28 10000', '2026-03-28 10000', '2026-04-28 10001'];
    expect(texts(planLoanEdit(sums, next, rows, null))).toEqual(want);
    expect(texts(editedInstallments(sums, next, rows))).toEqual(want);
  });
});

describe('a new plan', () => {
  it.each([
    ['2026-01-31', ['2026-01-31', '2026-02-28', '2026-03-31']],
    ['2026-02-28', ['2026-02-28', '2026-03-28', '2026-04-28']],
  ])('counts from its own First due date, %s', (firstDue, want) => {
    const input = loanSplitInput(plan(firstDue, 3), m(30000), day(firstDue));
    const split = input.ok ? splitInstallments(input.value) : null;
    expect(split?.ok === true && split.value.map((row) => row.dueOn)).toEqual(want);
  });
});

describe('a plan turned back on from the archive', () => {
  const archived = plan('2026-01-31', 4, { isArchived: true, archivedInstallmentCount: 3 });
  function restored(paymentsMade: number) {
    const input = {
      remaining: 30001,
      startOn: day('2026-01-01'),
      firstOn: day('2026-02-28'),
      withPlan: true,
      paymentsMade,
    };
    const result = planRestore(archived, input);
    if (!result.ok) throw new Error(result.error);
    return result.value;
  }

  it('goes back to the 31st when payments were made: the First due date stays 31 January', () => {
    const { patch, created } = restored(1);
    expect(patch.firstDueDate).toBeUndefined();
    expect(texts(created)).toEqual(['2026-02-28 10000', '2026-03-31 10000', '2026-04-30 10001']);
  });

  it('keeps the 28th when none was made: 28 February is the new First due date', () => {
    const { patch, created } = restored(0);
    expect(patch.firstDueDate).toBe('2026-02-28');
    const want = ['2026-02-28 10000', '2026-03-28 10000', '2026-04-28 10001'];
    expect(texts(created)).toEqual(want);
    // A Respread right after it gives the same plan again.
    const dates = created.map((row) => row.dueOn);
    expect(respread({ ...archived, ...patch }, dates, 30001, { done: 0 })).toEqual(want);
  });
});
