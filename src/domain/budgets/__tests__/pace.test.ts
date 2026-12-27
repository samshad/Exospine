import { describe, expect, it } from 'vitest';
import { paceOf, periodAt, todayMarker, TOO_LARGE, type Budget, type TotalAmount } from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';
import { budget, money } from './budget-fixtures';

function pace(b: Budget, today: string, counted: TotalAmount, index = 0) {
  const period = periodAt(b, index);
  if (period === null) throw new Error('fixture');
  return paceOf(b, period, day(today), counted);
}

const jan = budget({ amount: money(31000) });

describe('paceOf (story 52)', () => {
  it('expense with money left: per day remaining, today included', () => {
    expect(pace(jan, '2026-01-21', 9000)).toEqual({
      kind: 'remaining',
      perDay: 2000,
      daysLeft: 11,
    });
  });
  it('counts the last day as one day left', () => {
    expect(pace(jan, '2026-01-31', 0)).toEqual({ kind: 'remaining', perDay: 31000, daysLeft: 1 });
  });
  it('rounds the per-day amount half away from zero', () => {
    expect(pace(budget({ amount: money(100) }), '2026-01-29', 0).kind).toBe('remaining');
    expect(pace(budget({ amount: money(100) }), '2026-01-29', 0)).toMatchObject({ perDay: 33 });
    expect(pace(budget({ amount: money(101) }), '2026-01-30', 0)).toMatchObject({ perDay: 51 });
  });
  it('expense over: how much over and days left', () => {
    expect(pace(jan, '2026-01-21', 35000)).toEqual({ kind: 'over', amount: 4000, daysLeft: 11 });
  });
  it('income under target: per day needed', () => {
    const income = budget({ side: 'income', amount: money(31000) });
    expect(pace(income, '2026-01-21', 9000)).toEqual({
      kind: 'needed',
      perDay: 2000,
      daysLeft: 11,
    });
  });
  it('income over target: the amount above', () => {
    const income = budget({ side: 'income', amount: money(31000) });
    expect(pace(income, '2026-01-21', 35000)).toEqual({
      kind: 'above',
      amount: 4000,
      daysLeft: 11,
    });
  });
  it('is none for an ongoing Budget', () => {
    const ongoing = budget({ periodUnit: 'custom', endDate: null });
    expect(pace(ongoing, '2026-06-01', 0)).toEqual({ kind: 'none' });
  });
  it('is none for a one-time Budget before its start (story 57) and after its end', () => {
    const once = budget({ periodUnit: 'custom', endDate: day('2026-03-31') });
    expect(pace(once, '2025-12-31', 0)).toEqual({ kind: 'none' });
    expect(pace(once, '2026-04-01', 0)).toEqual({ kind: 'none' });
    expect(pace(once, '2026-03-31', 0)).toMatchObject({ kind: 'remaining', daysLeft: 1 });
  });
  it('is none for a period that is not the current one', () => {
    expect(pace(jan, '2026-02-10', 0)).toEqual({ kind: 'none' });
  });
  it('is none when the total is too large', () => {
    expect(pace(jan, '2026-01-21', TOO_LARGE)).toEqual({ kind: 'none' });
  });
});

describe('todayMarker (story 51)', () => {
  const period = () => {
    const p = periodAt(jan, 0);
    if (p === null) throw new Error('fixture');
    return p;
  };
  it('is the share of the period through today, today included', () => {
    expect(todayMarker(period(), day('2026-01-01'))).toBeCloseTo(100 / 31);
    expect(todayMarker(period(), day('2026-01-31'))).toBe(100);
  });
  it('is null outside the period', () => {
    expect(todayMarker(period(), day('2025-12-31'))).toBeNull();
    expect(todayMarker(period(), day('2026-02-01'))).toBeNull();
  });
  it('is null for a period with no end', () => {
    const open = periodAt(budget({ periodUnit: 'custom', periodLength: 1 }), 0);
    if (open === null) throw new Error('fixture');
    expect(todayMarker(open, day('2026-01-10'))).toBeNull();
  });
});
