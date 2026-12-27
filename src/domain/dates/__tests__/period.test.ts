import { describe, expect, it } from 'vitest';
import {
  formatPeriodLabel,
  isCurrentOrLater,
  isSteppablePeriodKind,
  periodOf,
  type PeriodKind,
  quarterOf,
  shiftPeriod,
  weekOf,
  startOfMonth,
} from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';

describe('periodOf', () => {
  it('makes a calendar Month, leap February included', () => {
    expect(periodOf('month', day('2026-12-12'))).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(periodOf('month', day('2028-02-10'))).toMatchObject({
      from: '2028-02-01',
      to: '2028-02-29',
    });
  });
  it('makes a calendar Year', () => {
    expect(periodOf('year', day('2026-06-30'))).toMatchObject({
      from: '2026-01-01',
      to: '2026-12-31',
    });
  });
  it('gives All time no range', () => {
    expect(periodOf('all-time', day('2026-12-12'))).toEqual({
      kind: 'all-time',
      from: null,
      to: null,
    });
  });
});

describe('shiftPeriod', () => {
  it('steps months across year ends, both ways', () => {
    const dec = periodOf('month', day('2026-12-12'));
    expect(shiftPeriod(dec, 1, 1)).toMatchObject({ from: '2027-01-01', to: '2027-01-31' });
    expect(shiftPeriod(shiftPeriod(dec, 1, 1), -1, 1)).toEqual(dec);
    expect(shiftPeriod(periodOf('month', day('2026-01-05')), -1, 1)).toMatchObject({
      from: '2025-12-01',
    });
  });
  it('steps years and leaves All time alone', () => {
    expect(shiftPeriod(periodOf('year', day('2026-06-01')), -1, 1)).toMatchObject({
      from: '2025-01-01',
      to: '2025-12-31',
    });
    const all = periodOf('all-time', day('2026-06-01'));
    expect(shiftPeriod(all, 1, 1)).toBe(all);
  });
  it('stays put at the edge of the supported years', () => {
    const last = periodOf('year', day('9999-05-05'));
    expect(shiftPeriod(last, 1, 1)).toBe(last);
    expect(periodOf('month', day('9999-12-01')).to).toBe('9999-12-31');
  });
});

describe('weekOf', () => {
  // 2026-12-20 is a Sunday.
  const sunday = day('2026-12-20');
  it.each([
    [0, '2026-12-20', '2026-12-26'],
    [1, '2026-12-14', '2026-12-20'],
    [2, '2026-12-15', '2026-12-21'],
    [3, '2026-12-16', '2026-12-22'],
    [4, '2026-12-17', '2026-12-23'],
    [5, '2026-12-18', '2026-12-24'],
    [6, '2026-12-19', '2026-12-25'],
  ])('starts on first day %i', (weekStart, from, to) => {
    expect(weekOf(sunday, weekStart)).toEqual({ kind: 'week', from, to });
  });
  it('crosses a year end', () => {
    expect(weekOf(day('2027-01-01'), 1)).toMatchObject({ from: '2026-12-28', to: '2027-01-03' });
  });
});

describe('quarterOf', () => {
  it('holds the quarter edges', () => {
    expect(quarterOf(day('2026-01-01'))).toMatchObject({ from: '2026-01-01', to: '2026-03-31' });
    expect(quarterOf(day('2026-06-30'))).toMatchObject({ from: '2026-04-01', to: '2026-06-30' });
    expect(quarterOf(day('2026-07-01'))).toMatchObject({ from: '2026-07-01', to: '2026-09-30' });
    expect(quarterOf(day('2026-12-31'))).toMatchObject({ from: '2026-10-01', to: '2026-12-31' });
  });
});

describe('shiftPeriod week and quarter', () => {
  it('steps a week by 7 days', () => {
    const week = weekOf(day('2026-12-20'), 0);
    expect(shiftPeriod(week, -1, 1)).toMatchObject({ from: '2026-12-13', to: '2026-12-19' });
    expect(shiftPeriod(week, 1, 1)).toMatchObject({ from: '2026-12-27', to: '2027-01-02' });
  });
  it('steps a quarter by 3 months across a year', () => {
    const q1 = quarterOf(day('2026-02-10'));
    expect(shiftPeriod(q1, -1, 1)).toMatchObject({ from: '2025-10-01', to: '2025-12-31' });
    expect(shiftPeriod(quarterOf(day('2026-11-10')), 1, 1)).toMatchObject({
      from: '2027-01-01',
      to: '2027-03-31',
    });
  });
  it('stays put at the edge of the supported years', () => {
    const last = quarterOf(day('9999-11-05'));
    expect(shiftPeriod(last, 1, 1)).toBe(last);
  });
  it('labels a quarter and a week', () => {
    expect(formatPeriodLabel(quarterOf(day('2026-05-05')))).toBe('Q2 2026');
    expect(formatPeriodLabel(weekOf(day('2026-12-20'), 0))).toBe('Dec 20, 2026 – Dec 26, 2026');
  });
});

describe('isSteppablePeriodKind', () => {
  it('is true for Week and Quarter', () => {
    expect(isSteppablePeriodKind('week')).toBe(true);
    expect(isSteppablePeriodKind('quarter')).toBe(true);
  });
  it('is true for Month, Year and Cycle only', () => {
    expect(['month', 'year', 'cycle'].every((k) => isSteppablePeriodKind(k as PeriodKind))).toBe(
      true,
    );
    expect(isSteppablePeriodKind('all-time')).toBe(false);
    expect(isSteppablePeriodKind('custom')).toBe(false);
  });
});

describe('isCurrentOrLater', () => {
  const today = day('2026-12-12');
  it('is true for the current and future periods and All time', () => {
    expect(isCurrentOrLater(periodOf('month', today), today)).toBe(true);
    expect(isCurrentOrLater(periodOf('month', day('2027-01-01')), today)).toBe(true);
    expect(isCurrentOrLater(periodOf('all-time', today), today)).toBe(true);
  });
  it('is false for a past period', () => {
    expect(isCurrentOrLater(periodOf('month', day('2026-11-30')), today)).toBe(false);
  });
});

describe('formatPeriodLabel', () => {
  it('reads Dec 2026, 2026 and All time', () => {
    const d = day('2026-12-12');
    expect(formatPeriodLabel(periodOf('month', d))).toBe('Dec 2026');
    expect(formatPeriodLabel(periodOf('year', d))).toBe('2026');
    expect(formatPeriodLabel(periodOf('all-time', d))).toBe('All time');
  });
});

describe('startOfMonth', () => {
  it('is the first day of the month holding the date', () => {
    expect(startOfMonth(day('2026-12-12'))).toBe('2026-12-01');
    expect(startOfMonth(day('2028-02-29'))).toBe('2028-02-01');
    expect(startOfMonth(day('2026-01-01'))).toBe('2026-01-01');
  });
});
