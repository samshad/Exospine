import { describe, expect, it } from 'vitest';

import {
  accountYearMonths,
  accountYearOpening,
  accountYearRange,
  accountYearStats,
  hasLaterMovement,
  minorUnits,
  type MonthTotalsGroup,
  TOO_LARGE,
} from '../..';
import { day, USD } from '../../__tests__/standard-entry-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';

const g = (
  month: string,
  amount: number | typeof TOO_LARGE,
  over: Partial<Omit<MonthTotalsGroup, 'amount' | 'month'>> = {},
): MonthTotalsGroup => ({
  currency: USD,
  kind: 'standard',
  categoryKind: 'income',
  direction: 'inflow',
  ...over,
  month: day(month),
  amount: amount === TOO_LARGE ? TOO_LARGE : must(minorUnits(amount)),
});
const out = (month: string, amount: number) =>
  g(month, amount, { categoryKind: 'expense', direction: 'outflow' });

const months = (year: number, today: string, groups: MonthTotalsGroup[]) =>
  accountYearMonths({ year, today: day(today), groups, count: null });

describe('accountYearMonths', () => {
  it('gives 12 months for a past year, January to this month for the current one, none for a future one', () => {
    expect(months(2025, '2026-03-15', [])).toHaveLength(12);
    expect(months(2026, '2026-03-15', []).map((m) => m.month)).toEqual([
      day('2026-01-01'),
      day('2026-02-01'),
      day('2026-03-01'),
    ]);
    expect(months(2027, '2026-03-15', [])).toEqual([]);
    expect(months(10_000, '2026-03-15', [])).toEqual([]);
  });

  it('opens with every movement before 1 January and carries the closing on', () => {
    const groups = [g('2025-11-01', 1000), out('2025-12-01', 300), g('2026-01-01', 50)];
    expect(accountYearOpening(2026, groups, null)).toBe(700);
    const rows = months(2026, '2026-03-10', [...groups, out('2026-03-01', 100)]);
    expect(rows.map((m) => [m.closing, m.change])).toEqual([
      [750, 50],
      [750, 0],
      [650, -100],
    ]);
  });

  it('moves the balance for Transfers and Balance Corrections, each signed by Direction', () => {
    const rows = months(2026, '2026-02-10', [
      g('2026-01-01', 500, { kind: 'balance-correction', categoryKind: null }),
      g('2026-01-01', 200, { kind: 'transfer', categoryKind: null, direction: 'outflow' }),
      g('2026-02-01', 40, { kind: 'transfer', categoryKind: null }),
    ]);
    expect(rows.map((m) => m.closing)).toEqual([300, 340]);
  });

  it('notes months before the first activity and the first one', () => {
    const rows = months(2026, '2026-04-10', [g('2026-03-01', 100)]);
    expect(rows.map((m) => [m.closing, m.note])).toEqual([
      [0, 'no-activity'],
      [0, 'no-activity'],
      [100, 'first-activity'],
      [100, null],
    ]);
  });

  it('notes nothing when the first activity was in an earlier year, and every month when it is later', () => {
    expect(months(2026, '2026-02-10', [g('2025-05-01', 100)]).map((m) => m.note)).toEqual([
      null,
      null,
    ]);
    expect(
      months(2025, '2026-02-10', [g('2026-01-01', 100)]).every((m) => m.note === 'no-activity'),
    ).toBe(true);
  });

  it('tags every highest and lowest month, and none for a flat year', () => {
    const rows = months(2026, '2026-05-10', [
      g('2026-01-01', 500),
      out('2026-02-01', 400),
      g('2026-03-01', 400),
      out('2026-04-01', 400),
    ]);
    expect(rows.map((m) => [m.closing, m.tag])).toEqual([
      [500, 'highest'],
      [100, 'lowest'],
      [500, 'highest'],
      [100, 'lowest'],
      [100, 'lowest'],
    ]);
    expect(months(2026, '2026-03-10', []).map((m) => m.tag)).toEqual([null, null, null]);
  });

  it('makes that month and every later closing too large for a too-large group', () => {
    const rows = months(2026, '2026-04-10', [g('2026-02-01', TOO_LARGE), g('2026-01-01', 5)]);
    expect(rows.map((m) => m.closing)).toEqual([5, TOO_LARGE, TOO_LARGE, TOO_LARGE]);
    expect(rows[1]?.change).toBe(TOO_LARGE);
    expect(rows[2]?.change).toBe(0);
    expect(rows.map((m) => m.tag)).toEqual([null, null, null, null]);
  });
});

describe('accountYearStats', () => {
  it('is null for no months', () => {
    expect(accountYearStats([], 0)).toBeNull();
  });

  it('gives opened, the year-to-date change, and every high and low month', () => {
    const groups = [g('2025-12-01', 100), g('2026-01-01', 400), out('2026-02-01', 450)];
    const rows = months(2026, '2026-03-10', groups);
    expect(accountYearStats(rows, accountYearOpening(2026, groups, null))).toEqual({
      opened: 100,
      ytdChange: -50,
      high: { months: [day('2026-01-01')], amount: 500 },
      low: { months: [day('2026-02-01'), day('2026-03-01')], amount: 50 },
    });
  });

  it('has no high or low when every month closes the same', () => {
    const groups = [g('2025-12-01', 100)];
    const rows = months(2026, '2026-03-10', groups);
    expect(accountYearStats(rows, accountYearOpening(2026, groups, null))).toMatchObject({
      opened: 100,
      ytdChange: 0,
      high: null,
      low: null,
    });
  });

  it('is too large when the closing is', () => {
    const rows = months(2026, '2026-02-10', [g('2026-01-01', TOO_LARGE)]);
    expect(accountYearStats(rows, 0)).toMatchObject({
      ytdChange: TOO_LARGE,
      high: { months: [], amount: TOO_LARGE },
    });
  });
});

describe('accountYearRange', () => {
  it('runs from the first activity year to this year, or only this year', () => {
    expect(accountYearRange(day('2023-06-01'), day('2026-03-15'))).toEqual({
      from: 2023,
      to: 2026,
    });
    expect(accountYearRange(null, day('2026-03-15'))).toEqual({ from: 2026, to: 2026 });
  });
  it('starts at this year when the first activity is dated later', () => {
    expect(accountYearRange(day('2027-02-01'), day('2026-03-15'))).toEqual({
      from: 2026,
      to: 2026,
    });
  });
});

describe('hasLaterMovement', () => {
  it('is true only for a group of a month after the last one shown, also a year later', () => {
    const last = day('2026-12-01');
    expect(hasLaterMovement([g('2026-11-01', 5), g('2026-12-01', 5)], last)).toBe(false);
    expect(hasLaterMovement([g('2027-01-01', 5)], last)).toBe(true);
    expect(hasLaterMovement([], last)).toBe(false);
  });
});
