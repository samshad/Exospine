import { describe, expect, it } from 'vitest';

import { forAll, type Random } from '../property';

const MAX = Number.MAX_SAFE_INTEGER;

function drawn(seed: number) {
  const values: unknown[] = [];
  forAll(seed, 50, (r: Random) => {
    values.push(r.int(-5, 5), r.int(0, MAX), r.bool(), r.pick(['a', 'b']), r.asciiString(8));
  });
  return values;
}

describe('the property runner', () => {
  it('gives the same values for the same seed, and others for another', () => {
    expect(drawn(7)).toEqual(drawn(7));
    expect(drawn(7)).not.toEqual(drawn(8));
  });

  it('keeps each value inside its range, big ranges too', () => {
    const big: number[] = [];
    forAll(1, 200, (r) => {
      const small = r.int(3, 4);
      expect([3, 4]).toContain(small);
      expect(r.asciiString(5)).toMatch(/^[ -~]{0,5}$/);
      big.push(r.int(0, MAX));
    });
    expect(big.every((n) => Number.isSafeInteger(n) && n >= 0)).toBe(true);
    // 32 random bits would leave the low bits of a big number empty.
    expect(big.some((n) => n % 2 ** 21 !== 0)).toBe(true);
    expect(big.some((n) => n > 2 ** 52)).toBe(true);
  });

  it('names the seed, the round and the first error, and keeps it as the cause', () => {
    const fault = new Error('too big');
    let round = 0;
    let thrown: unknown;
    try {
      forAll(42, 10, () => {
        round += 1;
        if (round === 3) throw fault;
      });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({ message: 'seed 42, round 2: too big', cause: fault });
    expect(round).toBe(3);
  });
});
