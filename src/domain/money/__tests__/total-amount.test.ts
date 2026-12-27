import { describe, expect, it } from 'vitest';

import {
  addTotalAmounts,
  anyTooLarge,
  isTooLarge,
  MAX_MINOR_UNITS,
  negateTotal,
  TOO_LARGE,
  totalFromBigInt,
} from '../..';

describe('total amounts', () => {
  it('keeps a sum exact up to 2^53 − 1 and too large past it, either sign', () => {
    const max = BigInt(MAX_MINOR_UNITS);
    expect(totalFromBigInt(max)).toBe(MAX_MINOR_UNITS);
    expect(totalFromBigInt(-max)).toBe(-MAX_MINOR_UNITS);
    expect(totalFromBigInt(max + 1n)).toBe(TOO_LARGE);
    expect(totalFromBigInt(-max - 1n)).toBe(TOO_LARGE);
    expect(Object.is(totalFromBigInt(0n), 0)).toBe(true);
  });

  it('adds and negates amounts, a too-large part making the result too large', () => {
    expect(addTotalAmounts(2, 3)).toBe(5);
    expect(addTotalAmounts(MAX_MINOR_UNITS, 1)).toBe(TOO_LARGE);
    expect(addTotalAmounts(TOO_LARGE, -5)).toBe(TOO_LARGE);
    expect(addTotalAmounts(1, TOO_LARGE)).toBe(TOO_LARGE);
    expect(negateTotal(7)).toBe(-7);
    expect(Object.is(negateTotal(0), 0)).toBe(true);
    expect(negateTotal(TOO_LARGE)).toBe(TOO_LARGE);
  });

  it('finds a too-large amount in a list, skipping nulls', () => {
    expect(isTooLarge(TOO_LARGE)).toBe(true);
    expect(isTooLarge(0)).toBe(false);
    expect(anyTooLarge([1, null, 2])).toBe(false);
    expect(anyTooLarge([1, null, TOO_LARGE])).toBe(true);
  });
});
