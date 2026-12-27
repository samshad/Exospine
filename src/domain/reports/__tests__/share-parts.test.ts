import { describe, expect, it } from 'vitest';

import { shareParts } from '../..';

const rows = (...amounts: number[]) =>
  amounts.map((a, i) => ({ key: `c${String(i)}`, amount: BigInt(a) }));

describe('shareParts', () => {
  it('groups a 2% Category into Other', () => {
    const parts = shareParts(rows(98, 2));
    expect(parts.named.map((r) => r.key)).toEqual(['c0']);
    expect(parts.other).toBe(2n);
  });
  it('keeps exactly 3% named', () => {
    const parts = shareParts(rows(97, 3));
    expect(parts.named).toHaveLength(2);
    expect(parts.other).toBeNull();
  });
  it('keeps 8 named of ten 9% Categories', () => {
    const parts = shareParts(rows(10, ...Array<number>(10).fill(9)));
    expect(parts.named).toHaveLength(8);
    expect(parts.other).toBe(27n);
  });
  it('gives no Other when every part stays named, and nothing for no rows', () => {
    expect(shareParts(rows(50, 30, 20)).other).toBeNull();
    expect(shareParts([])).toEqual({ named: [], other: null });
  });
});
