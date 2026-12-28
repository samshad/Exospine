import { describe, expect, it } from 'vitest';
import { countedAmount } from '../..';
import { m } from '../../__tests__/entry-fixtures';

describe('countedAmount', () => {
  it.each([
    ['the interest of a payment that has some', 4667, 4667],
    ['the full amount with no interest', null, 88000],
    ['the whole payment when it is all interest', 88000, 88000],
  ])('gives %s', (_name, interest, counted) => {
    const loanInterestAmount = interest === null ? null : m(interest);
    expect(countedAmount({ amount: m(88000), loanInterestAmount })).toBe(counted);
  });
});
