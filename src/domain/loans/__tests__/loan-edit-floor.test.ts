import { describe, expect, it } from 'vitest';

import { HOME_BOOK_ID, utcMillis, type Book, type Loan } from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';
import { checkLoanEdit } from '../loan-edit-check';
import type { LoanSums } from '../loan-edit-plan';
import { day, loan, m, waiting } from './loan-fixtures';

const START = day('2027-01-01');
const lists = { accounts: [], books: [{ id: HOME_BOOK_ID, isArchived: false } as Book] };

/** A Loan with `more` lent after its first amount and `paid` back in one payment. */
interface Saved {
  readonly first: number;
  readonly more: number;
  readonly paid: number;
  readonly over?: Partial<Loan>;
  readonly started?: LoanSums['started'];
}

/** The problems of an edit of that Loan; none when it is saved. */
function problemsOf(saved: Saved, edit: Partial<Loan>): readonly string[] {
  const stored = loan({
    principal: m(saved.first),
    countedCategoryId: category('transport').id,
    ...saved.over,
  });
  const sums: LoanSums = {
    loan: stored,
    started: saved.started ?? saved.first + saved.more,
    paid: saved.paid,
    forgiven: 0,
    paymentsMade: 1,
    otherRows: saved.more > 0 ? 2 : 1,
  };
  const left = Math.max(1, saved.first + saved.more - saved.paid);
  const read = {
    sums,
    startRow: { amount: stored.principal, occurredOn: START },
    waiting: stored.planKind === 'installments' ? [waiting('i1', '2027-03-10', left)] : [],
    createdAt: utcMillis(1),
    updatedAt: utcMillis(10),
  };
  const checked = checkLoanEdit({ loan: { ...stored, ...edit }, startOn: START }, read, lists);
  if (checked.ok) return [];
  return checked.error.reason === 'invalid' ? checked.error.problems : [checked.error.reason];
}

const plan = (installmentCount: number): Partial<Loan> => ({
  planKind: 'installments',
  installmentCount,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: day('2027-02-10'),
});

/** 100.00 lent, 500.00 more, 300.00 back. */
const SMALL_FIRST = { first: 10000, more: 50000, paid: 30000 };
/** 1,000.00 lent, 500.00 more, 1,200.00 back: the first amount can go down to 700.00. */
const FLOOR_700 = { first: 100000, more: 50000, paid: 120000 };

describe('the first amount of a Loan with more lent later', () => {
  it('saves a new name when more came back than was first lent', () => {
    expect(problemsOf(SMALL_FIRST, { name: 'Sam, car' })).toEqual([]);
  });

  it('saves a new name on an Installments Loan too', () => {
    expect(problemsOf({ ...SMALL_FIRST, over: plan(3) }, { name: 'Sam, car' })).toEqual([]);
  });

  it('goes down to what came back less what was lent later', () => {
    expect(problemsOf(FLOOR_700, { principal: m(70000) })).toEqual([]);
  });

  it('is refused one Minor Unit under that', () => {
    expect(problemsOf(FLOOR_700, { principal: m(69999) })).toEqual(['amount-below-settled']);
  });

  it('takes any amount above zero when the later rows cover what came back', () => {
    expect(problemsOf(SMALL_FIRST, { principal: m(1) })).toEqual([]);
  });

  it('still asks for an amount above zero', () => {
    expect(problemsOf(SMALL_FIRST, { principal: m(0) })).toEqual(['amount-not-positive']);
  });

  it('is not refused when Started is too large to count', () => {
    expect(problemsOf({ ...SMALL_FIRST, started: 'too-large' }, { name: 'Sam, car' })).toEqual([]);
  });
});

describe('whether what is left splits over the payments still to make', () => {
  /** 100.00 lent, 500.00 more, 599.98 back in one payment: 0.02 left. */
  const nearlyBack = { first: 10000, more: 50000, paid: 59998 };

  it('refuses a Flexible Loan turned into more Installments than Minor Units left', () => {
    expect(problemsOf(nearlyBack, plan(4))).toEqual(['installment-count-required']);
  });

  it('takes as many Installments as Minor Units left, the payment made not counted', () => {
    expect(problemsOf(nearlyBack, plan(3))).toEqual([]);
  });

  it('counts only the payments still to make on a Loan with nothing lent later', () => {
    expect(problemsOf({ first: 10000, more: 0, paid: 9998 }, plan(3))).toEqual([]);
  });

  it('saves a new name when the saved plan would no longer split', () => {
    const saved = { first: 10000, more: 0, paid: 9998, over: plan(4) };
    expect(problemsOf(saved, { name: 'Sam, car' })).toEqual([]);
  });
});
