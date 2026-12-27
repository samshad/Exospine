import { describe, expect, it } from 'vitest';

import { extraEdited, extraPaid, interestToFit, loanPartOf, moneyOf, waitingOf } from '../..';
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

const money = (amount: number, interest: number | null = null) => ({
  amount: m(amount),
  loanInterestAmount: interest === null ? null : m(interest),
});

describe('the extra money of a payment (#797, plan 3.3)', () => {
  const planned = money(88000, 4667);
  it.each([
    ['exact', money(88000, 4667), 0],
    ['more interest', money(88000, 8800), 0],
    ['less interest', money(88000), 0],
    ['less money', money(80000, 4667), 0],
    ['more money', money(150000, 4667), 62000],
    ['a late fee', money(92000, 8667), 0],
    ['more money, all interest', money(100000, 16667), 0],
    ['more money, part interest', money(100000, 10000), 6667],
    ['more money, no interest', money(100000), 12000],
    ['interest only', money(88000, 88000), 0],
  ])('%s', (_, paid, extra) => {
    expect(extraPaid(paid, planned)).toBe(extra);
  });

  it('is the whole Loan part when no Installment is paid', () => {
    expect(extraPaid(money(100000, 10000), null)).toBe(90000);
    expect(extraPaid(money(10000, 10000), null)).toBe(0);
  });
});

describe('the extra money of an edited payment (#797, plan 3.4)', () => {
  const payment = (amount: number, interest: number | null = null) => ({
    kind: 'loan-payment' as const,
    ...money(amount, interest),
  });
  it.each([
    ['$860.00 to $880.00', money(86000, 4667), payment(88000, 4667), 0],
    ['$800.00 to $880.00', money(80000, 4667), payment(88000, 4667), 0],
    ['$1,500.00 to $880.00', money(150000, 4667), payment(88000, 4667), -62000],
    ['$880.00 to $1,500.00', money(88000, 4667), payment(150000, 4667), 62000],
    ['a late fee', money(88000, 4667), payment(92000, 8667), 0],
    ['interest added', money(88000), payment(88000, 4667), 0],
    ['an extra payment corrected', money(30000), payment(40000), 0],
    ['the change of the Loan part is nearer zero', money(88000), payment(100000, 5000), 7000],
    ['the change above the plan is nearer zero', money(86000, 4667), payment(90000, 4667), 2000],
    ['signs that differ', money(100000, 20000), payment(95000), 0],
  ])('%s', (_, stored, next, extra) => {
    expect(extraEdited(stored, next, m(88000))).toBe(extra);
  });

  it('takes a row that comes back as a payment of no Installment', () => {
    expect(extraEdited(null, payment(100000, 10000), m(88000))).toBe(90000);
  });

  it('counts the whole change of a Forgiveness row', () => {
    const forgiven = { kind: 'loan-forgiveness' as const, ...money(40000) };
    expect(extraEdited(money(30000), forgiven, m(88000))).toBe(10000);
  });

  it('is none with no amount paid each time', () => {
    expect(extraEdited(money(88000), payment(150000), null)).toBe(0);
    expect(extraEdited(null, payment(150000), null)).toBe(0);
  });
});
