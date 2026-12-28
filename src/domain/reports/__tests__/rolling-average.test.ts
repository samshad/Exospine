import { describe, expect, it } from 'vitest';

import { averageDivisor, changeLabel, DEFAULT_LOOK_BACK, LOOK_BACKS, rollingAverage } from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';

describe('averageDivisor', () => {
  it('counts only the months since the first Posted Entry (ADR 0029)', () => {
    expect(averageDivisor(day('2026-04-01'), 12, day('2026-01-10'))).toBe(3);
  });
  it('is capped at the look-back, 24 months included', () => {
    expect(averageDivisor(day('2026-04-01'), 3, day('2020-01-10'))).toBe(3);
    expect(averageDivisor(day('2026-04-01'), 24, day('2020-01-10'))).toBe(24);
    expect(averageDivisor(day('2026-04-01'), 24, day('2025-01-10'))).toBe(15);
  });
  it('is 0 with no first Entry, or one in the month or later', () => {
    expect(averageDivisor(day('2026-04-01'), 12, null)).toBe(0);
    expect(averageDivisor(day('2026-04-01'), 12, day('2026-04-20'))).toBe(0);
    expect(averageDivisor(day('2026-04-01'), 12, day('2026-06-01'))).toBe(0);
  });
  it('lists the look-backs and the default', () => {
    expect(LOOK_BACKS).toEqual([3, 6, 12, 24]);
    expect(DEFAULT_LOOK_BACK).toBe(12);
  });
});

describe('rollingAverage', () => {
  it('divides only by the months since the first Entry: 300, not 75', () => {
    const prior = [...Array<number>(9).fill(0), 300, 280, 320];
    const divisor = averageDivisor(day('2026-04-01'), 12, day('2026-01-10'));
    expect(divisor).toBe(3);
    expect(rollingAverage(prior, divisor)).toBe(300);
  });
  it('is null for a divisor of 0', () => {
    expect(rollingAverage([100, 200], 0)).toBeNull();
  });
  it('averages the last 24 months of a 24-month window', () => {
    const prior = [...Array<number>(12).fill(1000), ...Array<number>(12).fill(0)];
    expect(rollingAverage(prior, 24)).toBe(500);
    expect(rollingAverage(prior, 12)).toBe(0);
  });
  it('rounds half away from zero', () => {
    expect(rollingAverage([1000, 1], 2)).toBe(501);
    expect(rollingAverage([-1000, -1], 2)).toBe(-501);
  });
});

describe('changeLabel', () => {
  it('is new when there is money and no average above 0', () => {
    expect(changeLabel(100, null)).toEqual({ kind: 'new' });
    expect(changeLabel(100, 0)).toEqual({ kind: 'new' });
  });
  it('is none when there is no money and no average above 0', () => {
    expect(changeLabel(0, null)).toEqual({ kind: 'none' });
    expect(changeLabel(-50, 0)).toEqual({ kind: 'none' });
  });
  it('never divides by a negative average (D13)', () => {
    const average = rollingAverage([-1000, -1], 2);
    expect(average).toBe(-501);
    expect(changeLabel(10, average)).toEqual({ kind: 'new' });
    expect(changeLabel(0, average)).toEqual({ kind: 'none' });
    expect(changeLabel(-5, average)).toEqual({ kind: 'none' });
  });
  it('gives a whole percent against a positive average', () => {
    expect(changeLabel(354, 300)).toEqual({ kind: 'percent', value: 18 });
    expect(changeLabel(264, 300)).toEqual({ kind: 'percent', value: -12 });
    expect(changeLabel(300, 300)).toEqual({ kind: 'percent', value: 0 });
    expect(changeLabel(0, 300)).toEqual({ kind: 'percent', value: -100 });
    expect(changeLabel(-50, 100)).toEqual({ kind: 'percent', value: -150 });
  });
  it('rounds a half percent away from zero', () => {
    expect(changeLabel(301, 200)).toEqual({ kind: 'percent', value: 51 });
    expect(changeLabel(99, 200)).toEqual({ kind: 'percent', value: -51 });
  });
  it('gives none when either side is too large', () => {
    expect(changeLabel('too-large', 300)).toEqual({ kind: 'none' });
    expect(changeLabel(300, 'too-large')).toEqual({ kind: 'none' });
  });
});
