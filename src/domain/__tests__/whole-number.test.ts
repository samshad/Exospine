import { describe, expect, it } from 'vitest';

import { parseWholeDigits, parseWholeNumberInRange } from '../whole-number';

describe('parseWholeDigits (plan 5.1 row 11)', () => {
  it.each([
    ['', null],
    ['0', null],
    ['007', 7],
    [' 12 ', 12],
    ['1.5', null],
    ['-1', null],
    ['1e3', null],
    ['999999', 999999],
    ['1000000', null],
  ])('reads "%s" with six digits as %s', (text, expected) => {
    expect(parseWholeDigits(text, 6)).toBe(expected);
  });
});

describe('parseWholeNumberInRange', () => {
  it('gives a whole number in range, both ends included', () => {
    expect(parseWholeNumberInRange('3', 1, 31, 1)).toBe(3);
    expect(parseWholeNumberInRange('1', 1, 31, 9)).toBe(1);
    expect(parseWholeNumberInRange('31', 1, 31, 9)).toBe(31);
    expect(parseWholeNumberInRange('-1', -1, 6, 0)).toBe(-1);
  });

  it('gives the fallback for no value, out of range, a fraction and text', () => {
    expect(parseWholeNumberInRange(undefined, 1, 31, 7)).toBe(7);
    expect(parseWholeNumberInRange('0', 1, 31, 7)).toBe(7);
    expect(parseWholeNumberInRange('32', 1, 31, 7)).toBe(7);
    expect(parseWholeNumberInRange('2.5', 1, 31, 7)).toBe(7);
    expect(parseWholeNumberInRange('x', 1, 31, 7)).toBe(7);
  });
});
