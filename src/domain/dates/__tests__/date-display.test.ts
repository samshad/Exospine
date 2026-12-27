import { describe, expect, it } from 'vitest';
import {
  civilDate,
  formatCivilDate,
  formatDateRange,
  formatDayHeader,
  formatLongDate,
  formatMonthName,
  formatMonthYear,
  formatShortMonth,
  monthDay,
  type CivilDate,
} from '../..';

const d = (y: number, m: number, day: number): CivilDate => {
  const r = civilDate(y, m, day);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe('formatCivilDate', () => {
  it('reads Mon D, YYYY', () => {
    expect(formatCivilDate(d(2026, 12, 12))).toBe('Dec 12, 2026');
    expect(formatCivilDate(d(2026, 1, 5))).toBe('Jan 5, 2026');
  });
});

describe('formatDateRange', () => {
  it('names both ends of a range', () => {
    expect(formatDateRange(d(2026, 12, 18), d(2026, 12, 19))).toBe('Dec 18, 2026 – Dec 19, 2026');
  });
  it('names a range of one day once', () => {
    expect(formatDateRange(d(2026, 12, 19), d(2026, 12, 19))).toBe('Dec 19, 2026');
  });
});

describe('formatDayHeader', () => {
  const today = d(2026, 12, 12);
  it('says Today and Yesterday', () => {
    expect(formatDayHeader(today, today)).toBe('Today \u00b7 Dec 12');
    expect(formatDayHeader(d(2026, 12, 11), today)).toBe('Yesterday \u00b7 Dec 11');
  });
  it('gives the full date otherwise, including future days', () => {
    expect(formatDayHeader(d(2026, 12, 10), today)).toBe('Dec 10, 2026');
    expect(formatDayHeader(d(2026, 12, 13), today)).toBe('Dec 13, 2026');
  });
  it('handles a year boundary', () => {
    expect(formatDayHeader(d(2025, 12, 31), d(2026, 1, 1))).toBe('Yesterday \u00b7 Dec 31');
  });
});

describe('long dates', () => {
  it('names the month and the full date', () => {
    expect(formatMonthName(d(2026, 12, 1))).toBe('December');
    expect(formatLongDate(d(2026, 12, 13))).toBe('Sunday, December 13, 2026');
    expect(formatLongDate(d(2028, 2, 29))).toBe('Tuesday, February 29, 2028');
    expect(formatLongDate(d(1969, 12, 31))).toBe('Wednesday, December 31, 1969');
  });
});

describe('formatMonthYear', () => {
  it('reads the long month name and the year', () => {
    expect(formatMonthYear(d(2026, 12, 12))).toBe('December 2026');
    expect(formatMonthYear(d(2027, 1, 31))).toBe('January 2027');
  });
});

describe('monthDay', () => {
  it('is the short month and day without the year', () => {
    expect(monthDay(d(2026, 12, 5))).toBe('Dec 5');
  });
});

describe('formatShortMonth', () => {
  it('is the short month name alone', () => {
    expect(formatShortMonth(d(2026, 3, 31))).toBe('Mar');
  });
});
