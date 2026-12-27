import { describe, expect, it } from 'vitest';

import { interestToFit, loanPartOf, moneyOf, waitingOf } from '../..';
import { loanEntry, m } from './loan-fixtures';

describe('the Loan part (#795)', () => {
  it('is the amount less the interest', () => {
    expect(loanPartOf({ amount: m(88000), loanInterestAmount: m(4667) })).toBe(83333);
  });

  it('is the amount of a row with no interest', () => {
    expect(loanPartOf({ amount: m(88000), loanInterestAmount: null })).toBe(88000);
    expect(loanPartOf(moneyOf({ amount: m(88000), interest: null }))).toBe(88000);
  });

  it('is the same for an Installment as for its row', () => {
    const rows = waitingOf([loanEntry({ amount: m(88000), loanInterestAmount: m(4667) })]);
    expect(rows.map((row) => row.interest)).toEqual([4667]);
    expect(rows.map((row) => loanPartOf(moneyOf(row)))).toEqual([83333]);
  });
});

describe('the interest that makes a row fit (#796)', () => {
  it('is what the amount has above what is left, else none', () => {
    expect(interestToFit(88000, 32000)).toBe(56000);
    expect(interestToFit(32000, 32000)).toBeNull();
    expect(interestToFit(31999, 32000)).toBeNull();
  });
});
