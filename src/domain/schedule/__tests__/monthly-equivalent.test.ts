import { describe, expect, it } from 'vitest';
import { minorUnits, monthlyEquivalent, type MinorUnits } from '../..';

const m = (n: number): MinorUnits => {
  const r = minorUnits(n);
  if (!r.ok) throw new Error('fixture');
  return r.value;
};

describe('monthlyEquivalent (story 93)', () => {
  it('reads $15 every 2 weeks as $32.50 a month', () => {
    expect(monthlyEquivalent(m(1500), 2, 'weekly')).toBe(3250);
  });

  it('reads 1,000 daily as 30,438', () => {
    expect(monthlyEquivalent(m(1000), 1, 'daily')).toBe(30438);
  });

  it('counts monthly and yearly by their own rule', () => {
    expect(monthlyEquivalent(m(1000), 1, 'monthly')).toBe(1000);
    expect(monthlyEquivalent(m(1000), 2, 'monthly')).toBe(500);
    expect(monthlyEquivalent(m(12000), 1, 'yearly')).toBe(1000);
    expect(monthlyEquivalent(m(1000), 1, 'yearly')).toBe(83);
  });

  it('counts zero for a missing or unknown repeat', () => {
    expect(monthlyEquivalent(m(1500), null, 'weekly')).toBe(0);
    expect(monthlyEquivalent(m(1500), 2, null)).toBe(0);
    expect(monthlyEquivalent(m(1500), 0, 'weekly')).toBe(0);
    expect(monthlyEquivalent(m(1500), 2, 'hourly' as never)).toBe(0);
  });
});
