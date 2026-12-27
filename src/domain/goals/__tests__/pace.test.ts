import { describe, expect, it } from 'vitest';
import { goalPace, paceMonths } from '../..';
import { day, goal, m } from './goal-fixtures';

const g = (target: string, amount = 120000) =>
  goal({ targetAmount: m(amount), targetDate: day(target) });

describe('paceMonths (B10)', () => {
  it('counts a date 10 days away as 1 month', () => {
    expect(paceMonths(day('2026-12-10'), day('2026-12-20'))).toBe(1);
    expect(paceMonths(day('2026-12-25'), day('2027-01-04'))).toBe(1);
  });
  it('adds one when the target day is after today', () => {
    expect(paceMonths(day('2026-12-10'), day('2027-02-10'))).toBe(2);
    expect(paceMonths(day('2026-12-10'), day('2027-02-11'))).toBe(3);
    expect(paceMonths(day('2026-12-10'), day('2027-02-09'))).toBe(2);
    expect(paceMonths(day('2026-12-10'), day('2027-01-20'))).toBe(2);
  });
  it('is at least 1 for the same day', () => {
    expect(paceMonths(day('2026-12-10'), day('2026-12-10'))).toBe(1);
  });
});

describe('goalPace (stories 20, 21)', () => {
  const today = day('2026-12-10');
  it('divides what is left over the months, half away from zero', () => {
    expect(goalPace(g('2027-02-10'), 0, today)).toEqual({
      kind: 'pace',
      perMonth: 60000,
      months: 2,
    });
    expect(goalPace(g('2027-02-10', 1001), 0, today)).toEqual({
      kind: 'pace',
      perMonth: 501,
      months: 2,
    });
  });
  it('uses what is left, not the Target', () => {
    expect(goalPace(g('2027-02-10'), 20000, today)).toEqual({
      kind: 'pace',
      perMonth: 50000,
      months: 2,
    });
  });
  it('is passed when the date is before today', () => {
    expect(goalPace(g('2026-12-09'), 0, today)).toEqual({ kind: 'passed' });
  });
  it('is still a pace on the target day itself', () => {
    expect(goalPace(g('2026-12-10'), 0, today)).toEqual({
      kind: 'pace',
      perMonth: 120000,
      months: 1,
    });
  });
  it('is reached when nothing is left, even past the date', () => {
    expect(goalPace(g('2026-12-09'), 120000, today)).toEqual({ kind: 'reached' });
    expect(goalPace(g('2027-02-10'), 130000, today)).toEqual({ kind: 'reached' });
  });
  it('is none without a target date', () => {
    expect(goalPace(goal(), 0, today)).toEqual({ kind: 'none' });
  });
});
