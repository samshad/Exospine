import { describe, expect, it } from 'vitest';
import { TOO_LARGE, trajectorySeries, type DayTotal } from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';
import { budget, money, periodOf } from './budget-fixtures';

const b = budget({ amount: money(10000) });
const jan = periodOf(b, 0);
const feb = periodOf(b, 1);
const nov = periodOf(budget({ startDate: day('2025-11-01') }), 0);
const dt = (d: string, total: number | typeof TOO_LARGE): DayTotal => ({
  day: day(d),
  entries: 1,
  total,
});

function series(over: Partial<Parameters<typeof trajectorySeries>[0]> = {}) {
  return trajectorySeries({
    budget: b,
    period: jan,
    today: day('2026-01-04'),
    days: [dt('2026-01-01', 100), dt('2026-01-03', 250)],
    prior: [],
    mode: 'cumulative',
    range: 'full',
    ...over,
  });
}

describe('trajectorySeries (story 100)', () => {
  it('runs a cumulative line over the full axis with the limit, stopping at today', () => {
    const s = series();
    expect(s.axis).toHaveLength(31);
    expect(s.axis[0]).toBe(1);
    expect(s.current.slice(0, 5)).toEqual([100, 100, 350, 350, null]);
    expect(s.current[30]).toBeNull();
    expect(s.limit).toBe(10000);
    expect(s.tooLarge).toBe(false);
  });
  it('gives each day on its own in Daily, with no limit line', () => {
    const s = series({ mode: 'daily' });
    expect(s.current.slice(0, 5)).toEqual([100, 0, 250, 0, null]);
    expect(s.limit).toBeNull();
  });
  it('ends the axis at today in to-today and cuts prior lines there', () => {
    const s = series({
      period: feb,
      today: day('2026-02-03'),
      days: [dt('2026-02-02', 50)],
      prior: [{ period: jan, days: [dt('2026-01-01', 70), dt('2026-01-20', 5)] }],
      range: 'to-today',
    });
    expect(s.axis).toEqual([1, 2, 3]);
    expect(s.current).toEqual([0, 50, 50]);
    expect(s.prior[0]?.points).toEqual([70, 70, 70]);
  });
  it('shows every day of a finished period in to-today and none of a future one', () => {
    const finished = series({ range: 'to-today', today: day('2026-03-01') });
    expect(finished.axis).toHaveLength(31);
    expect(finished.current[30]).toBe(350);
    const future = series({ range: 'to-today', today: day('2025-12-01') });
    expect(future.axis).toEqual([1]);
    expect(future.current).toEqual([null]);
  });
  it('lines prior periods up by day number and leaves a short tail null', () => {
    const s = series({
      period: feb,
      today: day('2026-03-05'),
      days: [dt('2026-02-02', 50)],
      prior: [{ period: jan, days: [dt('2026-01-31', 70)] }],
      range: 'full',
    });
    expect(s.axis).toHaveLength(31);
    expect(s.current[27]).toBe(50);
    expect(s.current[28]).toBeNull();
    expect(s.prior).toHaveLength(1);
    expect(s.prior[0]?.from).toBe(jan.from);
    expect(s.prior[0]?.to).toBe(jan.to);
    expect(s.prior[0]?.points[29]).toBe(0);
    expect(s.prior[0]?.points[30]).toBe(70);
  });
  it('leaves the tail of a shorter prior period null', () => {
    const s = series({ prior: [{ period: nov, days: [] }] });
    expect(s.prior[0]?.points[29]).toBe(0);
    expect(s.prior[0]?.points[30]).toBeNull();
  });
  it('is too large, with no points, when any day total is', () => {
    const s = series({ days: [dt('2026-01-01', TOO_LARGE)] });
    expect(s).toMatchObject({ tooLarge: true, current: [], prior: [], limit: null });
  });
  it('is too large when a prior period total is', () => {
    expect(series({ prior: [{ period: feb, days: [dt('2026-02-01', TOO_LARGE)] }] }).tooLarge).toBe(
      true,
    );
  });
  it('is too large when the running sum passes the limit of a total', () => {
    const big = Number.MAX_SAFE_INTEGER;
    expect(series({ days: [dt('2026-01-01', big), dt('2026-01-02', big)] }).tooLarge).toBe(true);
  });
  it('lets refunds take the line below zero', () => {
    const s = series({ days: [dt('2026-01-01', -300), dt('2026-01-02', 100)] });
    expect(s.current.slice(0, 3)).toEqual([-300, -200, -200]);
    expect(series({ mode: 'daily', days: [dt('2026-01-01', -300)] }).current[0]).toBe(-300);
  });
  it('runs an ongoing Budget from its start to today', () => {
    const open = budget({ periodUnit: 'custom', endDate: null });
    const period = periodOf(open, 0);
    const s = trajectorySeries({
      budget: open,
      period,
      today: day('2026-01-10'),
      days: [],
      prior: [],
      mode: 'cumulative',
      range: 'to-today',
    });
    expect(s.axis).toHaveLength(10);
  });
  it('ignores day totals outside the period', () => {
    expect(series({ days: [dt('2025-12-31', 900), dt('2026-02-01', 900)] }).current[0]).toBe(0);
  });
});
