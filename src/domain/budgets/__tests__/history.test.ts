import { describe, expect, it } from 'vitest';
import {
  averageOf,
  completedTotals,
  historyPeriods,
  periodRows,
  TOO_LARGE,
  type DayTotal,
} from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';
import { budget, money, periodOf } from './budget-fixtures';

const b = budget({ amount: money(1000) });
const dt = (d: string, total: number): DayTotal => ({ day: day(d), entries: 1, total });

describe('historyPeriods (stories 101, 102)', () => {
  it('lists the current period first, then back in time', () => {
    const list = historyPeriods(b, day('2026-04-15'), 3);
    expect(list.map((p) => p.index)).toEqual([3, 2, 1]);
  });
  it('stops at the first period', () => {
    const list = historyPeriods(b, day('2026-02-15'), 12);
    expect(list.map((p) => p.index)).toEqual([1, 0]);
  });
  it('gives the last period first for an ended Budget', () => {
    const ended = budget({ endDate: day('2026-02-20') });
    expect(historyPeriods(ended, day('2026-06-01'), 5).map((p) => p.index)).toEqual([1, 0]);
  });
  it('gives one period for a Budget not yet started', () => {
    expect(historyPeriods(b, day('2025-06-01'), 5).map((p) => p.index)).toEqual([0]);
  });
});

describe('periodRows', () => {
  const periods = historyPeriods(b, day('2026-03-10'), 3);
  const days = [
    dt('2026-03-02', 400),
    dt('2026-02-10', 1200),
    dt('2026-02-11', -100),
    dt('2026-01-05', 10),
  ];
  const rows = periodRows({ budget: b, periods, days, today: day('2026-03-10') });
  it('folds day totals into each period with offset and current', () => {
    expect(rows.map((r) => [r.period.index, r.offset, r.total, r.current])).toEqual([
      [2, 0, 400, true],
      [1, 1, 1100, false],
      [0, 2, 10, false],
    ]);
  });
  it('carries the progress of each period', () => {
    expect(rows[0]?.progress.ratio).toBe(40);
    expect(rows[1]?.progress.overspent).toBe(true);
    expect(rows[1]?.progress.status).toBe('over');
  });
  it('reads a period with a too-large day as too large', () => {
    const r = periodRows({
      budget: b,
      periods,
      days: [{ day: day('2026-03-02'), entries: 1, total: TOO_LARGE }],
      today: day('2026-03-10'),
    });
    expect(r[0]?.total).toBe(TOO_LARGE);
    expect(r[0]?.progress.ratio).toBeNull();
  });
  it('keeps a period with no days at zero', () => {
    const p = periodOf(b, 5);
    expect(
      periodRows({ budget: b, periods: [p], days: [], today: day('2026-07-01') })[0]?.total,
    ).toBe(0);
  });
  it('tags no period current once the Budget has ended, and counts its last period as finished', () => {
    const ended = budget({ amount: money(1000), endDate: day('2026-02-28') });
    const today = day('2026-06-01');
    const r = periodRows({
      budget: ended,
      periods: historyPeriods(ended, today, 5),
      days: [],
      today,
    });
    expect(r.map((row) => [row.offset, row.current, row.finished])).toEqual([
      [0, false, true],
      [1, false, true],
    ]);
  });
});

describe('averageOf (§9 P7)', () => {
  it('is null with no finished period', () => {
    expect(averageOf([])).toBeNull();
    const rows = periodRows({
      budget: b,
      periods: historyPeriods(b, day('2026-01-10'), 5),
      days: [dt('2026-01-02', 5)],
      today: day('2026-01-10'),
    });
    expect(averageOf(completedTotals(rows))).toBeNull();
  });
  it('leaves the current period out', () => {
    const rows = periodRows({
      budget: b,
      periods: historyPeriods(b, day('2026-03-10'), 3),
      days: [dt('2026-03-02', 9999), dt('2026-02-10', 100), dt('2026-01-10', 201)],
      today: day('2026-03-10'),
    });
    expect(averageOf(completedTotals(rows))).toBe(151);
  });
  it('counts no period of a Budget not yet started', () => {
    const today = day('2025-06-01');
    const rows = periodRows({ budget: b, periods: historyPeriods(b, today, 5), days: [], today });
    expect(rows.map((r) => [r.current, r.finished])).toEqual([[false, false]]);
    expect(averageOf(completedTotals(rows))).toBeNull();
  });
  it('rounds half away from zero', () => {
    expect(averageOf([1, 2])).toBe(2);
    expect(averageOf([-1, -2])).toBe(-2);
  });
  it('is too large when a total is', () => {
    expect(averageOf([1, TOO_LARGE])).toBe(TOO_LARGE);
  });
  it('does not overflow on large exact totals', () => {
    const big = Number.MAX_SAFE_INTEGER;
    expect(averageOf([big, big])).toBe(big);
  });
});
