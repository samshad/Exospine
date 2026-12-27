/** How many Installments an edit makes when the person did not change the count (#690, line 3). */
import { describe, expect, it } from 'vitest';

import { HOME_BOOK_ID, utcMillis, type Book, type Loan } from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';
import type { WaitingInstallment } from '../installment-changes';
import type { Installment } from '../installment-split';
import { checkLoanEdit } from '../loan-edit-check';
import { editedInstallments, planLoanEdit, type LoanSums } from '../loan-edit-plan';
import { day, loan, m, waiting } from './loan-fixtures';

const texts = (rows: readonly Installment[] | null) =>
  rows?.map((row) => `${row.dueOn} ${String(row.amount)}`) ?? null;

interface Saved {
  readonly sums: LoanSums;
  readonly rows: readonly WaitingInstallment[];
}

/** A monthly plan of `count` from 10 January 2027 with `done` payments made, `paid` in all. */
function saved(
  principal: number,
  count: number,
  { done, paid }: { readonly done: number; readonly paid: number },
  rows: readonly WaitingInstallment[],
): Saved {
  const stored = loan({
    principal: m(principal),
    countedCategoryId: category('transport').id,
    planKind: 'installments',
    installmentCount: count,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: day('2027-01-10'),
  });
  const sums: LoanSums = {
    loan: stored,
    started: principal,
    paid,
    forgiven: 0,
    paymentsMade: done,
    otherRows: done,
  };
  return { sums, rows };
}

/** The rows an edit saves and the ones its preview shows. */
function edited({ sums, rows }: Saved, edit: Partial<Loan>) {
  const next = { ...sums.loan, ...edit };
  const { principal: from } = sums.loan;
  const change = next.principal === from ? null : { from, to: next.principal };
  return {
    save: texts(planLoanEdit(sums, next, rows, change)),
    preview: texts(editedInstallments(sums, next, rows)),
  };
}
const both = (want: readonly string[]) => ({ save: want, preview: want });

/** 300.00 over 3. Three extra payments of 5.00 came off the last Installment; all three wait. */
const threeExtra = saved(30000, 3, { done: 3, paid: 1500 }, [
  waiting('a', '2027-01-10', 10000),
  waiting('b', '2027-02-10', 10000),
  waiting('c', '2027-03-10', 8500),
]);
/** 400.00 over 4, all four paid, and 50.00 lent later: 50.00 is owed and none waits. */
const allPaid: Saved = (() => {
  const { sums } = saved(40000, 4, { done: 4, paid: 40000 }, []);
  return { sums: { ...sums, started: 45000, otherRows: 5 }, rows: [] };
})();

describe('an edit that leaves the count as it is', () => {
  it('spreads a new amount over the three that wait, whatever extra was paid', () => {
    const want = ['2027-01-10 10500', '2027-02-10 10500', '2027-03-10 10500'];
    expect(edited(threeExtra, { principal: m(33000) })).toEqual(both(want));
  });

  it('spreads over the three that wait when only the interval changed', () => {
    const want = ['2027-01-10 9500', '2027-03-10 9500', '2027-05-10 9500'];
    expect(edited(threeExtra, { intervalCount: 2 })).toEqual(both(want));
  });

  it('makes one when all payments were made and a new amount is owed', () => {
    const want = ['2027-05-10 15000'];
    expect(edited(allPaid, { principal: m(50000) })).toEqual(both(want));
  });

  it('makes one when all payments were made, money is owed and the interval changed', () => {
    expect(edited(allPaid, { intervalCount: 2 })).toEqual(both(['2027-05-10 5000']));
  });

  it('shows the three that wait before anything is changed', () => {
    const want = ['2027-01-10 10000', '2027-02-10 10000', '2027-03-10 8500'];
    expect(edited(threeExtra, {})).toEqual({ save: null, preview: want });
  });
});

describe('an edit that changes the count', () => {
  it('makes the new count less the payments made', () => {
    const want = ['2027-01-10 14250', '2027-02-10 14250'];
    expect(edited(threeExtra, { installmentCount: 5 })).toEqual(both(want));
  });

  it('makes them after the last payment when none waits', () => {
    const want = ['2027-05-10 2500', '2027-06-10 2500'];
    expect(edited(allPaid, { installmentCount: 6 })).toEqual(both(want));
  });
});

describe('an amount too small for the Installments that wait', () => {
  const lists = { accounts: [], books: [{ id: HOME_BOOK_ID, isArchived: false } as Book] };

  /** Saves a new amount as the app does: checked, then planned; the rows the Loan then has. */
  function after({ sums, rows }: Saved, principal: number) {
    const wish = { loan: { ...sums.loan, principal: m(principal) }, startOn: day('2027-01-01') };
    const read = {
      sums,
      startRow: { amount: sums.loan.principal, occurredOn: wish.startOn },
      waiting: rows,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(2),
    };
    const checked = checkLoanEdit(wish, read, lists);
    if (!checked.ok) return checked.error;
    const change = { from: sums.loan.principal, to: wish.loan.principal };
    return texts(planLoanEdit(sums, checked.value, rows, change) ?? rows);
  }

  /** 600.00 over 6, one paid: five of 100.00 wait. */
  const fiveWait = saved(
    60000,
    6,
    { done: 1, paid: 10000 },
    ['02', '03', '04', '05', '06'].map((month) => waiting(month, `2027-${month}-10`, 10000)),
  );

  it('makes as many as the 8 cents that are left can fill, not 500.00 of old rows', () => {
    expect(after(fiveWait, 10008)).toEqual([
      '2027-02-10 2',
      '2027-03-10 2',
      '2027-04-10 2',
      '2027-05-10 2',
    ]);
  });

  it('makes two when 2 cents are left and three wait after extra payments', () => {
    expect(after(threeExtra, 1502)).toEqual(['2027-01-10 1', '2027-02-10 1']);
  });

  it('makes two when 2 cents are left and three of four wait', () => {
    const threeWait = saved(40000, 4, { done: 1, paid: 10000 }, [
      waiting('a', '2027-02-10', 10000),
      waiting('b', '2027-03-10', 10000),
      waiting('c', '2027-04-10', 10000),
    ]);
    expect(after(threeWait, 10002)).toEqual(['2027-02-10 1', '2027-03-10 1']);
  });
});
