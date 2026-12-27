import { describe, expect, it } from 'vitest';

describe('domain toolchain smoke test', () => {
  it('runs Vitest against the domain layer', () => {
    expect(true).toBe(true);
  });

  it('can represent the largest stored amount (2^53 - 1 minor units) exactly', () => {
    const maxMinorUnits = 2 ** 53 - 1;

    expect(Number.MAX_SAFE_INTEGER).toBe(maxMinorUnits);
    expect(Number.isSafeInteger(maxMinorUnits)).toBe(true);
    expect(Number.isSafeInteger(maxMinorUnits + 1)).toBe(false);
  });
});
