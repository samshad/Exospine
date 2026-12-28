import { describe, expect, it } from 'vitest';

import type { CategoryId } from '../..';
import { changedPaymentCategory } from '../loan-account';

const category = (id: string) => id as CategoryId;
const sub = 'sub' as CategoryId;
const LOAN = {
  startMode: 'none',
  countedCategoryId: category('counted'),
  interestCategoryId: category('bank'),
} as const;

describe('the Category of a payment row whose money changes', () => {
  it.each([
    ['none to none', null, null, 'other', 'other', sub],
    ['a stored zero to none', 0, null, 'other', 'other', sub],
    ['none to some', null, 500, 'other', 'bank', null],
    ['none to some, same Category', null, 500, 'bank', 'bank', sub],
    ['some to none', 500, null, 'bank', 'counted', null],
    ['some to none, same Category', 500, null, 'counted', 'counted', sub],
    ['some to some', 500, 400, 'other', 'bank', null],
    ['some to some, same Category', 500, 400, 'bank', 'bank', sub],
  ])('%s', (_, before, after, stored, categoryId, subcategoryId) => {
    const row = {
      categoryId: category(stored),
      subcategoryId: sub,
      loanInterestAmount: before as never,
    };
    expect(changedPaymentCategory(LOAN, row, after)).toEqual({ categoryId, subcategoryId });
  });

  it('takes the chosen Category on a Loan with no interest Category', () => {
    const loan = { ...LOAN, interestCategoryId: null };
    const row = { categoryId: null, subcategoryId: null, loanInterestAmount: null };
    expect(changedPaymentCategory(loan, row, 500, category('fees'))).toEqual({
      categoryId: 'fees',
      subcategoryId: null,
    });
  });
});
