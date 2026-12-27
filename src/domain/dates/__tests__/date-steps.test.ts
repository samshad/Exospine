import { describe, expect, it } from 'vitest';
import { type CivilDate, parseCivilDate } from '../civil-date';
import { dayStep, daysInRange, LAST_CIVIL_DATE, monthsBetween } from '../date-steps';

function d(text: string): CivilDate {
  const r = parseCivilDate(text);
  if (!r.ok) throw new Error(`bad fixture ${text}`);
  return r.value;
}

describe('dayStep', () => {
  it('adds days like addDays and gives null past the end of the calendar', () => {
    expect(dayStep(d('2026-12-31'), 1)).toBe('2027-01-01');
    expect(dayStep(d('9999-12-31'), 1)).toBeNull();
    expect(dayStep(d('0000-01-01'), -1)).toBeNull();
  });
});

describe('monthsBetween', () => {
  it('counts month boundaries, negative when earlier, ignoring the day', () => {
    expect(monthsBetween(d('2026-01-31'), d('2026-03-01'))).toBe(2);
    expect(monthsBetween(d('2026-03-01'), d('2025-12-31'))).toBe(-3);
    expect(monthsBetween(d('2026-05-02'), d('2026-05-30'))).toBe(0);
  });
});

describe('LAST_CIVIL_DATE', () => {
  it('is the last day of year 9999', () => {
    expect(LAST_CIVIL_DATE).toBe('9999-12-31');
  });
});

describe('daysInRange', () => {
  it('lists every day, both ends included, across a month end', () => {
    expect(daysInRange(d('2026-12-30'), d('2027-01-02'))).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  it('gives one day for a one-day range and none when the end is first', () => {
    expect(daysInRange(d('2026-12-12'), d('2026-12-12'))).toEqual(['2026-12-12']);
    expect(daysInRange(d('2026-12-13'), d('2026-12-12'))).toEqual([]);
  });
});
