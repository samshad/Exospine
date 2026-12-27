import {
  civilDate,
  type CivilDate,
  cycleOf,
  customPeriod,
  periodOf,
  quarterOf,
  weekOf,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { periodFromParam, periodParam } from '../period/period-param';
import { stepLabel } from '../period/period-texts';

function day(year: number, month: number, d: number): CivilDate {
  const made = civilDate(year, month, d);
  if (!made.ok) throw new Error('bad date');
  return made.value;
}

const TODAY = day(2026, 3, 14);

describe('period param', () => {
  it('reads back each period it writes, and rejects others', () => {
    const date = day(2026, 3, 14);
    const month = periodOf('month', date);
    const year = periodOf('year', date);
    const all = periodOf('all-time', date);
    expect(periodParam(month, TODAY)).toBe('2026-03');
    expect(periodParam(year, TODAY)).toBe('2026');
    expect(periodParam(all, TODAY)).toBe('all');
    expect(periodFromParam('2026-03', 1, TODAY)).toEqual(month);
    expect(periodFromParam('2026', 1, TODAY)).toEqual(year);
    expect(periodFromParam('all', 1, TODAY)).toEqual(all);
    for (const bad of [null, '', 'week', '2026-13', '2026-00', '26-03', '2026-3', '2026-03-01']) {
      expect(periodFromParam(bad, 1, TODAY)).toBeNull();
    }
  });

  it('writes and reads a Cycle by its first day', () => {
    const cycle = cycleOf(day(2026, 3, 25), 25);
    expect(periodParam(cycle, TODAY)).toBe('cycle-2026-03-25');
    expect(periodFromParam('cycle-2026-03-25', 25, TODAY)).toEqual(cycle);
  });

  it('writes bare cycle for the Cycle holding today and reads it as today`s Cycle', () => {
    const cycle = cycleOf(TODAY, 10);
    expect(periodParam(cycle, TODAY)).toBe('cycle');
    expect(periodFromParam('cycle', 10, TODAY)).toEqual(cycle);
    expect(periodFromParam('cycle', 20, day(2026, 3, 25))).toEqual(cycleOf(day(2026, 3, 25), 20));
  });

  it('reads a Cycle link under another start day as the Cycle holding that date', () => {
    expect(periodFromParam('cycle-2026-03-25', 1, TODAY)).toEqual(cycleOf(day(2026, 3, 25), 1));
  });

  it('writes and reads a quarter as YYYY-Qn', () => {
    const quarter = quarterOf(day(2026, 8, 9));
    expect(periodParam(quarter, TODAY)).toBe('2026-Q3');
    expect(periodFromParam('2026-Q3', 1, TODAY)).toEqual(quarter);
    expect(periodFromParam('2026-Q1', 1, TODAY)).toEqual(quarterOf(day(2026, 1, 1)));
    for (const bad of ['2026-Q0', '2026-Q5', '2026-q3', '2026Q3']) {
      expect(periodFromParam(bad, 1, TODAY)).toBeNull();
    }
  });

  it('writes and reads a week by its first day, and refuses a bad one', () => {
    const week = weekOf(day(2026, 12, 20), 1);
    expect(periodParam(week, TODAY)).toBe('week-2026-12-14');
    expect(periodFromParam('week-2026-12-14', 1, TODAY)).toEqual(week);
    expect(periodFromParam('week-2026-02-30', 1, TODAY)).toBeNull();
    expect(periodFromParam('week-9999-12-30', 1, TODAY)).toBeNull();
  });

  it('writes and reads a Custom range, and refuses a bad one', () => {
    const range = customPeriod(day(2026, 3, 1), day(2026, 4, 15));
    expect(range).not.toBeNull();
    if (range === null) return;
    expect(periodParam(range, TODAY)).toBe('2026-03-01_2026-04-15');
    expect(periodFromParam('2026-03-01_2026-04-15', 1, TODAY)).toEqual(range);
    expect(periodFromParam('2026-04-15_2026-03-01', 1, TODAY)).toBeNull();
    expect(periodFromParam('2026-02-30_2026-03-01', 1, TODAY)).toBeNull();
    expect(periodFromParam('cycle-2026-02-30', 1, TODAY)).toBeNull();
    expect(periodFromParam('cycle-', 1, TODAY)).toBeNull();
  });
});

describe('stepLabel', () => {
  it.each([
    ['week', 'Previous week', 'Next week'],
    ['quarter', 'Previous quarter', 'Next quarter'],
    ['month', 'Previous month', 'Next month'],
    ['year', 'Previous year', 'Next year'],
    ['cycle', 'Previous cycle', 'Next cycle'],
  ] as const)('names the arrows for a %s', (kind, previous, next) => {
    expect(stepLabel(-1, kind)).toBe(previous);
    expect(stepLabel(1, kind)).toBe(next);
  });
});
