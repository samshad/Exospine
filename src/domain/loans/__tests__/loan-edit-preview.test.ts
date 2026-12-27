/** With no plan field changed, the preview is the Installments that wait (#690). */
import { describe, expect, it } from 'vitest';

import type { Loan } from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';
import type { WaitingInstallment } from '../installment-changes';
import { editedInstallments, planLoanEdit, type LoanSums } from '../loan-edit-plan';
import { day, loan, m, waiting } from './loan-fixtures';

/** A monthly plan from 26 January 2027 with `done` payments made, `paid` in all. */
function saved(
  principal: number,
  count: number,
  done: number,
  paid: number,
  over: Partial<Loan> = {},
): LoanSums {
  const stored = loan({
    principal: m(principal),
    countedCategoryId: category('transport').id,
    planKind: 'installments',
    installmentCount: count,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: day('2027-01-26'),
    ...over,
  });
  return {
    loan: stored,
    started: principal,
    paid,
    forgiven: 0,
    paymentsMade: done,
    otherRows: done,
  };
}

const A = saved(70000, 4, 4, 40000);
const B = saved(60000, 3, 1, 30000);
const B_ROWS = [waiting('b2', '2027-02-26', 20000), waiting('b3', '2027-03-26', 10000)];
const C = saved(40000, 4, 1, 10000);
const C_ROWS = ['02', '03', '04'].map((mm) => waiting(mm, `2027-${mm}-26`, 10000));

function edited(sums: LoanSums, rows: readonly WaitingInstallment[], edit: Partial<Loan>) {
  const next = { ...sums.loan, ...edit };
  const { principal: from } = sums.loan;
  const change = next.principal === from ? null : { from, to: next.principal };
  const texts = (list: readonly { dueOn: string; amount: number }[] | null) =>
    list?.map((row) => `${row.dueOn} ${String(row.amount)}`) ?? null;
  return {
    save: texts(planLoanEdit(sums, next, rows, change)),
    preview: texts(editedInstallments(sums, next, rows)),
  };
}

const B_WAIT = ['2027-02-26 20000', '2027-03-26 10000'];
const C_WAIT = ['2027-02-26 10000', '2027-03-26 10000', '2027-04-26 10000'];

describe('no plan field changed', () => {
  it('A, none waits: no preview', () => {
    expect(edited(A, [], { name: 'x' })).toEqual({ save: null, preview: null });
  });

  it('B, uneven: the rows that wait', () => {
    expect(edited(B, B_ROWS, { name: 'x' })).toEqual({ save: null, preview: B_WAIT });
  });

  it('C, healthy: the rows that wait', () => {
    expect(edited(C, C_ROWS, { name: 'x' })).toEqual({ save: null, preview: C_WAIT });
  });

  it('a change that was typed back reads the same', () => {
    expect(edited(B, B_ROWS, {})).toEqual({ save: null, preview: B_WAIT });
  });

  it('sorts rows handed over in the wrong order, soonest first', () => {
    expect(edited(B, B_ROWS.toReversed(), { name: 'x' }).preview).toEqual(B_WAIT);
  });
});

describe('a plan field changed', () => {
  it('shows the new split', () => {
    const want = ['2027-02-26 15000', '2027-04-26 15000'];
    expect(edited(B, B_ROWS, { intervalCount: 2 })).toEqual({ save: want, preview: want });
  });

  it('shows the rows that wait when the split equals them', () => {
    const one = saved(40000, 1, 0, 0);
    const rows = [waiting('w', '2027-01-26', 40000)];
    const want = { save: null, preview: ['2027-01-26 40000'] };
    expect(edited(one, rows, { intervalUnit: 'weekly' })).toEqual(want);
  });

  it('has no preview when it cannot be split', () => {
    expect(edited(C, C_ROWS, { installmentCount: null }).preview).toBeNull();
  });

  it('a Loan stored without an interval: name only shows the new split, as saved', () => {
    const sums = saved(60000, 3, 1, 30000, { intervalCount: null, intervalUnit: null });
    const got = edited(sums, B_ROWS, { intervalCount: 1, intervalUnit: 'monthly' });
    const want = ['2027-02-26 15000', '2027-03-26 15000'];
    expect(got).toEqual({ save: want, preview: want });
  });
});

describe('archived and Flexible', () => {
  it('an archived Loan shows the plan a Restore makes', () => {
    const sums = saved(60000, 3, 1, 30000, { isArchived: true, archivedInstallmentCount: 2 });
    expect(edited(sums, [], { name: 'x' })).toEqual({
      save: null,
      preview: ['2027-02-26 15000', '2027-03-26 15000'],
    });
  });

  it('a Flexible Loan has none', () => {
    const flexible: LoanSums = { ...B, loan: loan({ principal: m(60000) }) };
    expect(edited(flexible, B_ROWS, { name: 'x' }).preview).toBeNull();
  });
});
