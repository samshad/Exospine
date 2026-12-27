import { describe, expect, it } from 'vitest';

import { day } from '../../__tests__/standard-entry-fixtures';
import { formatDateRange, formatPeriodLabel } from '../date-display';
import {
  customPeriod,
  cycleOf,
  isCurrentOrLater,
  periodOf,
  shiftPeriod,
  type Period,
} from '../period';

function range(period: Period): [string | null, string | null] {
  return [period.from, period.to];
}

describe('cycleOf', () => {
  it('runs from the start day to the day before the next start', () => {
    expect(range(cycleOf(day('2026-03-25'), 25))).toEqual(['2026-03-25', '2026-04-24']);
    expect(range(cycleOf(day('2026-04-24'), 25))).toEqual(['2026-03-25', '2026-04-24']);
    expect(cycleOf(day('2026-03-25'), 25).kind).toBe('cycle');
  });

  it('starts in the previous month before the start day, across a year end', () => {
    expect(range(cycleOf(day('2027-01-10'), 25))).toEqual(['2026-12-25', '2027-01-24']);
  });

  it('is the calendar month on day 1', () => {
    expect(range(cycleOf(day('2026-03-14'), 1))).toEqual(['2026-03-01', '2026-03-31']);
  });

  it('starts on a short month`s last day', () => {
    expect(range(cycleOf(day('2026-03-10'), 31))).toEqual(['2026-02-28', '2026-03-30']);
    expect(range(cycleOf(day('2028-03-10'), 31))).toEqual(['2028-02-29', '2028-03-30']);
    expect(range(cycleOf(day('2026-04-10'), 31))).toEqual(['2026-03-31', '2026-04-29']);
    expect(range(cycleOf(day('2026-03-10'), 30))).toEqual(['2026-02-28', '2026-03-29']);
  });

  it('gives All time out of range', () => {
    expect(cycleOf(day('9999-12-31'), 25).kind).toBe('all-time');
  });
});

describe('shiftPeriod', () => {
  it('steps a Cycle back and forward, across a year end', () => {
    const cycle = cycleOf(day('2027-01-10'), 25);
    expect(range(shiftPeriod(cycle, -1, 25))).toEqual(['2026-11-25', '2026-12-24']);
    expect(range(shiftPeriod(cycle, 1, 25))).toEqual(['2027-01-25', '2027-02-24']);
  });

  it('makes the day-31 round trip', () => {
    for (const [year, leap] of [
      ['2026', '28'],
      ['2028', '29'],
    ] as const) {
      const start = cycleOf(day(`${year}-04-10`), 31);
      expect(range(start)).toEqual([`${year}-03-31`, `${year}-04-29`]);
      const back = shiftPeriod(start, -1, 31);
      expect(range(back)).toEqual([`${year}-02-${leap}`, `${year}-03-30`]);
      const back2 = shiftPeriod(back, -1, 31);
      expect(range(back2)).toEqual([`${year}-01-31`, `${year}-02-${String(Number(leap) - 1)}`]);
      expect(range(shiftPeriod(shiftPeriod(back2, 1, 31), 1, 31))).toEqual(range(start));
    }
  });

  it('leaves a Custom range, Month, Year and All time as before', () => {
    const custom = customPeriod(day('2026-03-01'), day('2026-04-15'));
    expect(custom).not.toBeNull();
    if (custom !== null) expect(shiftPeriod(custom, 1, 1)).toBe(custom);
    const date = day('2026-03-14');
    expect(range(shiftPeriod(periodOf('month', date), 1, 1))).toEqual(['2026-04-01', '2026-04-30']);
    expect(range(shiftPeriod(periodOf('year', date), -1, 1))).toEqual(['2025-01-01', '2025-12-31']);
    expect(shiftPeriod(periodOf('all-time', date), 1, 1).kind).toBe('all-time');
  });

  it('stays put at the first and last representable years', () => {
    const first = cycleOf(day('0000-01-10'), 1);
    expect(shiftPeriod(first, -1, 1)).toBe(first);
    const year = periodOf('year', day('0000-06-01'));
    expect(shiftPeriod(year, -1, 1)).toBe(year);
    const last = cycleOf(day('9999-12-15'), 31);
    expect(shiftPeriod(last, 1, 31)).toBe(last);
  });

  it('stops the next arrow at the Cycle holding today', () => {
    const cycle = cycleOf(day('2026-03-30'), 25);
    expect(isCurrentOrLater(cycle, day('2026-03-30'))).toBe(true);
    expect(isCurrentOrLater(shiftPeriod(cycle, -1, 25), day('2026-03-30'))).toBe(false);
  });
});

describe('customPeriod and labels', () => {
  it('refuses a backwards range and keeps a one-day range', () => {
    expect(customPeriod(day('2026-04-02'), day('2026-04-01'))).toBeNull();
    expect(customPeriod(day('2026-04-01'), day('2026-04-01'))?.kind).toBe('custom');
  });

  it('labels a range with both ends', () => {
    expect(formatDateRange(day('2026-03-25'), day('2026-04-24'))).toBe(
      'Mar 25, 2026 – Apr 24, 2026',
    );
    expect(formatPeriodLabel(cycleOf(day('2026-03-25'), 25))).toBe('Mar 25, 2026 – Apr 24, 2026');
    const custom = customPeriod(day('2026-03-01'), day('2026-04-15'));
    if (custom === null) throw new Error('range');
    expect(formatPeriodLabel(custom)).toBe('Mar 1, 2026 – Apr 15, 2026');
    expect(formatPeriodLabel(periodOf('month', day('2026-12-05')))).toBe('Dec 2026');
  });
});
