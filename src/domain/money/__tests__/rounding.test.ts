import { describe, expect, it } from 'vitest';
import { divideRoundHalfAwayFromZero, divideRoundUp } from '../..';

describe('divideRoundHalfAwayFromZero', () => {
  it('rounds exact halves away from zero', () => {
    expect(divideRoundHalfAwayFromZero(5n, 2n)).toBe(3n);
    expect(divideRoundHalfAwayFromZero(-5n, 2n)).toBe(-3n);
    expect(divideRoundHalfAwayFromZero(5n, -2n)).toBe(-3n);
    expect(divideRoundHalfAwayFromZero(-5n, -2n)).toBe(3n);
    expect(divideRoundHalfAwayFromZero(1n, 2n)).toBe(1n);
    expect(divideRoundHalfAwayFromZero(-1n, 2n)).toBe(-1n);
  });

  it('rounds non-halves to the nearest whole number', () => {
    expect(divideRoundHalfAwayFromZero(7n, 3n)).toBe(2n);
    expect(divideRoundHalfAwayFromZero(10n, 3n)).toBe(3n);
    expect(divideRoundHalfAwayFromZero(-10n, 3n)).toBe(-3n);
    expect(divideRoundHalfAwayFromZero(6n, 3n)).toBe(2n);
    expect(divideRoundHalfAwayFromZero(0n, 7n)).toBe(0n);
  });

  it('stays exact beyond Number precision', () => {
    expect(divideRoundHalfAwayFromZero(9007199254740991n * 99999n, 100000n + 99999n)).toBe(
      4503577109259768n,
    );
  });

  it('refuses division by zero', () => {
    expect(() => divideRoundHalfAwayFromZero(1n, 0n)).toThrow(RangeError);
  });
});

describe('divideRoundUp', () => {
  it('rounds any remainder up and keeps exact divisions', () => {
    expect(divideRoundUp(10000n, 3n)).toBe(3334n);
    expect(divideRoundUp(1n, 3n)).toBe(1n);
    expect(divideRoundUp(9000n, 3n)).toBe(3000n);
    expect(divideRoundUp(0n, 3n)).toBe(0n);
  });

  it('refuses a negative numerator or a denominator not above zero', () => {
    expect(() => divideRoundUp(-1n, 3n)).toThrow(RangeError);
    expect(() => divideRoundUp(1n, 0n)).toThrow(RangeError);
  });
});
