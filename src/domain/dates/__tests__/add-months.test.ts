import { describe, expect, it } from 'vitest';
import { addMonths, dayInMonth } from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';

describe('dayInMonth', () => {
  it('gives the day, or the month`s last day when it is shorter', () => {
    expect(dayInMonth(2026, 2, 31)).toBe('2026-02-28');
    expect(dayInMonth(2028, 2, 31)).toBe('2028-02-29');
    expect(dayInMonth(2026, 3, 25)).toBe('2026-03-25');
    expect(dayInMonth(2026, 4, 31)).toBe('2026-04-30');
  });
  it('gives null when the year is out of range', () => {
    expect(dayInMonth(10000, 1, 1)).toBeNull();
    expect(dayInMonth(-1, 12, 25)).toBeNull();
  });
});

describe('addMonths', () => {
  it('snaps to the last day of a shorter target month', () => {
    expect(addMonths(day('2026-12-31'), -2)).toBe('2026-10-31');
    expect(addMonths(day('2026-04-30'), -2)).toBe('2026-02-28');
    expect(addMonths(day('2026-03-31'), -2)).toBe('2026-01-31');
  });
  it('lands on Feb 29 in a leap year', () => {
    expect(addMonths(day('2028-04-30'), -2)).toBe('2028-02-29');
  });
  it('crosses a year boundary', () => {
    expect(addMonths(day('2026-01-31'), -2)).toBe('2025-11-30');
    expect(addMonths(day('2026-11-15'), 3)).toBe('2027-02-15');
  });
});
