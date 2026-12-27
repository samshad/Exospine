import { describe, expect, it } from 'vitest';

import { parseWholeNumberInRange } from '../whole-number';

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
