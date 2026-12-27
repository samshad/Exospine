import { describe, expect, it } from 'vitest';
import { sharePercents } from '../..';

describe('sharePercents', () => {
  it('gives whole shares that sum to 100 (largest remainder, earlier row on a tie)', () => {
    expect(sharePercents([100n, 100n, 100n])).toEqual([34, 33, 33]);
    expect(sharePercents([1n, 2n, 4n])).toEqual([14, 29, 57]);
  });
  it('is exact beyond the safe integer range', () => {
    const big = 9_007_199_254_740_993n;
    expect(sharePercents([big, big])).toEqual([50, 50]);
  });
  it('gives zeros for no money, and an empty list for none', () => {
    expect(sharePercents([0n, 0n])).toEqual([0, 0]);
    expect(sharePercents([])).toEqual([]);
  });
  it('gives zeros when any amount is negative, even if the sum is positive', () => {
    expect(sharePercents([-5n, 20n])).toEqual([0, 0]);
  });
  it('gives a zero amount 0 beside real money', () => {
    expect(sharePercents([0n, 5n])).toEqual([0, 100]);
  });
});
