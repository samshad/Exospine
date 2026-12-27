/** An edit of an archived Loan previews what a restore then makes, and writes no row (#690). */
import { describe, expect, it } from 'vitest';

import { HOME_BOOK_ID, utcMillis, type Book, type Loan } from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';
import type { WaitingInstallment } from '../installment-changes';
import type { Installment } from '../installment-split';
import { editedArchivedCount, planRestore } from '../loan-archive';
import { checkLoanEdit } from '../loan-edit-check';
import {
  editedInstallments,
  editedRemaining,
  planLoanEdit,
  type LoanSums,
} from '../loan-edit-plan';
import { day, loan, m, waiting } from './loan-fixtures';

const lists = { accounts: [], books: [{ id: HOME_BOOK_ID, isArchived: false } as Book] };
const START = day('2027-01-01');

const texts = (rows: readonly Installment[] | null) =>
  (rows ?? []).map((row) => `${row.dueOn} ${String(row.amount)}`);

interface Archived {
  readonly principal: number;
  readonly paid: number;
  readonly done: number;
  /** The count the Loan remembers. */
  readonly kept: number | null;
}

/** An archived monthly plan of 4 from 10 January 2027. */
function archived({ principal, paid, done, kept }: Archived): LoanSums {
  return {
    loan: loan({
      principal: m(principal),
      countedCategoryId: category('transport').id,
      planKind: 'installments',
      installmentCount: 4,
      intervalCount: 1,
      intervalUnit: 'monthly',
      firstDueDate: day('2027-01-10'),
      isArchived: true,
      archivedInstallmentCount: kept,
    }),
    started: principal,
    paid,
    forgiven: 0,
    paymentsMade: done,
    otherRows: done,
  };
}

/** Saves the edit, then restores the Loan from the date the preview starts at. */
function editAndRestore(
  sums: LoanSums,
  edit: Partial<Loan>,
  firstOn: string,
  rows: readonly WaitingInstallment[] = [],
) {
  const read = {
    sums,
    startRow: { amount: sums.loan.principal, occurredOn: START },
    waiting: rows,
    createdAt: utcMillis(1),
    updatedAt: utcMillis(2),
  };
  const checked = checkLoanEdit({ loan: { ...sums.loan, ...edit }, startOn: START }, read, lists);
  if (!checked.ok) throw new Error(JSON.stringify(checked.error));
  const next = checked.value;
  const from = sums.loan.principal;
  const change = next.principal === from ? null : { from, to: next.principal };
  const restored = planRestore(
    { ...next, archivedInstallmentCount: editedArchivedCount(sums, next) },
    {
      remaining: editedRemaining(sums, next.principal),
      firstOn: day(firstOn),
      startOn: START,
      withPlan: true,
      paymentsMade: sums.paymentsMade,
    },
  );
  if (!restored.ok) throw new Error(restored.error);
  return {
    save: planLoanEdit(sums, next, rows, change),
    preview: texts(editedInstallments(sums, next, rows)),
    restored: texts(restored.value.created),
    payment: next.monthlyPayment,
  };
}

const USED_UP = { principal: 70000, paid: 40000, done: 4 };

describe('an amount edit of an archived Loan', () => {
  it.each([
    {
      name: 'count used up, one remembered: one row of 400.00',
      from: { ...USED_UP, kept: 1 },
      to: 80000,
      firstOn: '2027-05-10',
      want: ['2027-05-10 40000'],
      payment: 40000,
    },
    {
      name: 'count used up, 0 remembered: no plan',
      from: { ...USED_UP, kept: 0 },
      to: 80000,
      firstOn: '2027-05-10',
      want: [],
      payment: null,
    },
    {
      name: 'nothing remembered: no plan',
      from: { ...USED_UP, kept: null },
      to: 80000,
      firstOn: '2027-05-10',
      want: [],
      payment: null,
    },
    {
      name: 'two of four paid, three remembered: 3 x 110.00',
      from: { principal: 50000, paid: 20000, done: 2, kept: 3 },
      to: 53000,
      firstOn: '2027-03-10',
      want: ['2027-03-10 11000', '2027-04-10 11000', '2027-05-10 11000'],
      payment: 11000,
    },
    {
      name: '0.02 left, three remembered: saved, and no plan',
      from: { principal: 40000, paid: 10000, done: 1, kept: 3 },
      to: 10002,
      firstOn: '2027-02-10',
      want: [],
      payment: null,
    },
  ])('$name', ({ from, to, firstOn, want, payment }) => {
    const result = editAndRestore(archived(from), { principal: m(to) }, firstOn);
    expect(result).toEqual({ save: null, preview: want, restored: want, payment });
  });

  it('removes the rows it still holds when the cents left are too few for a restore', () => {
    const sums = archived({ principal: 40000, paid: 10000, done: 1, kept: 3 });
    const rows = [waiting('a', '2027-02-10', 30000)];
    expect(editAndRestore(sums, { principal: m(10002) }, '2027-02-10', rows).save).toEqual([]);
  });
});

describe('a count typed on an archived Loan', () => {
  const sums = archived({ principal: 50000, paid: 20000, done: 2, kept: 3 });

  it('previews and restores the new count less the payments made', () => {
    const want = ['2027-03-10 15000', '2027-04-10 15000'];
    const same = archived({ principal: 50000, paid: 20000, done: 2, kept: 3 });
    const five = { ...same, loan: { ...same.loan, installmentCount: 5 } };
    const result = editAndRestore(five, { installmentCount: 4 }, '2027-03-10');
    expect(result).toEqual({ save: null, preview: want, restored: want, payment: 15000 });
  });

  it('is still refused when what is left cannot fill it', () => {
    const edit = { principal: m(20002), installmentCount: 6 };
    expect(() => editAndRestore(sums, edit, '2027-03-10')).toThrow('installment-count-required');
  });
});
