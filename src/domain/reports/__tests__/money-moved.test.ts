import { describe, expect, it } from 'vitest';

import { TOO_LARGE } from '../..';
import { moneyMoved } from '../report-breakdown';

describe('moneyMoved (plan 5.1 row 12)', () => {
  it('adds the amounts whatever their sign', () => {
    expect(moneyMoved([-300, 200])).toBe(500);
  });

  it('is Infinity when one amount is too large', () => {
    expect(moneyMoved([200, TOO_LARGE])).toBe(Number.POSITIVE_INFINITY);
  });

  it('is 0 for no amounts', () => {
    expect(moneyMoved([])).toBe(0);
  });
});
