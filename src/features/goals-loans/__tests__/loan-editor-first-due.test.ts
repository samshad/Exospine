import type { CategoryId, CivilDate } from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildLoan, loanFormErrors } from '../model/loan-editor';
import { type LoanForm, newLoanForm } from '../model/loan-form';
import { monthlyPlan, newLoanContext, openedLoan, START } from './loan-editor-fixtures';
import { BOOK, usd } from './loan-fixtures';

const BEFORE = ['first-due-before-start'];
const on = (date: string) => date as CivilDate;

const newForm = (firstDue: string): LoanForm => ({
  ...newLoanForm({ currency: usd, bookId: BOOK, today: START }),
  name: 'Loan to Sam',
  amountText: '1000',
  startMode: 'none',
  countedCategoryId: 'c1' as CategoryId,
  planKind: 'installments',
  countText: '4',
  firstDueDate: on(firstDue),
});

/** The problems of a saved plan opened, changed and saved; it started on 10 March. */
function edited(firstDue: string, edit: Partial<LoanForm>, paid = 0) {
  const { form, ctx } = openedLoan(monthlyPlan(4, firstDue), { paid });
  return buildLoan({ ...form, ...edit }, { ...ctx, storedStartOn: START }).problems;
}

describe('the Loan editor: a First due date before the Start date', () => {
  it('is refused on a new Loan, with its text under the field', () => {
    const { problems, form, floorText } = buildLoan(newForm('2027-03-01'), newLoanContext);
    expect(problems).toEqual(BEFORE);
    expect(loanFormErrors(problems, new Set(), form, floorText)).toEqual({
      firstDue: 'The first due date is before the start date',
    });
  });

  it('may be the Start date itself', () => {
    expect(buildLoan(newForm(START), newLoanContext).problems).toEqual([]);
  });

  it('is refused when either date is moved so, no payment made', () => {
    expect(edited('2027-04-10', { startDate: on('2027-04-11') })).toEqual(BEFORE);
    expect(edited('2027-04-10', { firstDueDate: on('2027-03-01') })).toEqual(BEFORE);
  });

  it('does not stop a new name on a Loan that is already saved so', () => {
    expect(edited('2027-03-01', { name: 'Sam, car' })).toEqual([]);
  });

  it('is not refused once a payment is made', () => {
    expect(edited('2027-04-10', { startDate: on('2027-04-11') }, 25000)).toEqual([]);
  });
});
