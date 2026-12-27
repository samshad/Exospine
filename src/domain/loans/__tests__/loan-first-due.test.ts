import { describe, expect, it } from 'vitest';

import { HOME_BOOK_ID, utcMillis, validateLoan, type Book, type Loan } from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';
import { checkLoanEdit } from '../loan-edit-check';
import { day, loan, waiting } from './loan-fixtures';

const lists = { accounts: [], books: [{ id: HOME_BOOK_ID, isArchived: false } as Book] };
const START = '2027-03-10';
const BEFORE = ['first-due-before-start'];

const plan = (firstDue: string): Loan =>
  loan({
    countedCategoryId: category('transport').id,
    planKind: 'installments',
    installmentCount: 4,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: day(firstDue),
  });
const flexible = loan({ countedCategoryId: category('transport').id });

const newLoan = (wished: Loan) =>
  validateLoan(wished, { ...lists, startDate: day(START), floor: 0n, termMonths: null });

/** The problems of an edit of `stored`, started on 10 March; none when it is saved. */
function edit(
  stored: Loan,
  over: Partial<Loan>,
  { startOn = START, paymentsMade = 0, hasStartRow = true } = {},
) {
  const paid = paymentsMade * 25000;
  const read = {
    sums: {
      loan: stored,
      started: stored.principal,
      paid,
      forgiven: 0,
      paymentsMade,
      otherRows: paymentsMade,
    },
    startRow: hasStartRow ? { amount: stored.principal, occurredOn: day(START) } : null,
    waiting: stored.planKind === 'installments' ? [waiting('i1', '2027-05-10', 100000 - paid)] : [],
    createdAt: utcMillis(1),
    updatedAt: utcMillis(10),
  };
  const checked = checkLoanEdit(
    { loan: { ...stored, ...over }, startOn: day(startOn) },
    read,
    lists,
  );
  if (checked.ok) return [];
  return checked.error.reason === 'invalid' ? checked.error.problems : [checked.error.reason];
}

describe('a First due date before the Start date', () => {
  it('is refused on a new Installments Loan', () => {
    expect(newLoan(plan('2027-03-01'))).toEqual(BEFORE);
  });

  it('may be the Start date itself, and does not matter on a Flexible Loan', () => {
    expect(newLoan(plan(START))).toEqual([]);
    expect(newLoan({ ...flexible, firstDueDate: day('2027-03-01') })).toEqual([]);
  });

  it('is refused when an edit moves the First due date there', () => {
    expect(edit(plan('2027-04-10'), { firstDueDate: day('2027-03-01') })).toEqual(BEFORE);
  });

  it('is refused when an edit moves the Start date past it', () => {
    expect(edit(plan('2027-04-10'), {}, { startOn: '2027-04-11' })).toEqual(BEFORE);
    expect(edit(plan('2027-04-10'), {}, { startOn: '2027-04-10' })).toEqual([]);
  });

  it('is refused when a Flexible Loan is turned into Installments, no payment made', () => {
    expect(edit(flexible, plan('2027-03-01'))).toEqual(BEFORE);
    // A Loan restored without its plan is Flexible and still holds the date.
    const restored = { ...flexible, firstDueDate: day('2027-03-01') };
    expect(edit(restored, plan('2027-03-01'))).toEqual(BEFORE);
  });

  it('does not stop a new name on a Loan that is already saved so', () => {
    expect(edit(plan('2027-03-01'), { name: 'Sam, car' })).toEqual([]);
  });

  it('counts the Start date as not changed on a Loan without a Principal row', () => {
    const noRow = { startOn: '2027-04-11', hasStartRow: false };
    expect(edit(plan('2027-04-10'), { name: 'Sam, car' }, noRow)).toEqual([]);
    expect(edit(plan('2027-04-10'), { firstDueDate: day('2027-04-09') }, noRow)).toEqual(BEFORE);
  });

  it('is not refused once a payment is made', () => {
    const made = { startOn: '2027-04-11', paymentsMade: 1 };
    expect(edit(plan('2027-04-10'), {}, made)).toEqual([]);
  });
});
