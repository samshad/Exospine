import { describe, expect, it } from 'vitest';
import { startsNegative } from '../account-starting-sign';

describe('startsNegative', () => {
  it('is true only for a Credit card', () => {
    expect(startsNegative('credit-card')).toBe(true);
    expect(startsNegative('checking')).toBe(false);
    expect(startsNegative('savings')).toBe(false);
  });
});
