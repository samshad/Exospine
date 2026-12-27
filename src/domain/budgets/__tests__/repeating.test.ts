import { describe, expect, it } from 'vitest';
import { isRepeatingBudget } from '../..';
import { budget } from './budget-fixtures';

describe('isRepeatingBudget', () => {
  it('is true for a repeat unit and false for one-time or ongoing (custom)', () => {
    expect(isRepeatingBudget(budget({ periodUnit: 'monthly' }))).toBe(true);
    expect(isRepeatingBudget(budget({ periodUnit: 'weekly' }))).toBe(true);
    expect(isRepeatingBudget(budget({ periodUnit: 'custom', endDate: null }))).toBe(false);
  });
});
