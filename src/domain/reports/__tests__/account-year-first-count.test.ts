/**
 * The Balance Corrections of the first counted day are the balance the Account opened with, so the
 * months before it count back from that figure.
 */
import { describe, expect, it } from 'vitest';

import {
  type AccountFirstCount,
  accountYearMonths,
  accountYearOpening,
  accountYearStats,
  minorUnits,
  type MonthTotalsGroup,
  TOO_LARGE,
} from '../..';
import { day, USD } from '../../__tests__/standard-entry-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';

const g = (month: string, signed: number, kind: 'standard' | 'balance-correction' = 'standard') =>
  ({
    currency: USD,
    kind,
    categoryKind: null,
    direction: signed < 0 ? 'outflow' : 'inflow',
    month: day(month),
    amount: must(minorUnits(Math.abs(signed))),
  }) satisfies MonthTotalsGroup;
const fix = (month: string, signed: number) => g(month, signed, 'balance-correction');
const count = (on: string, amount: AccountFirstCount['amount']): AccountFirstCount => ({
  on: day(on),
  amount,
});

const spent = [g('2026-10-01', -10000), g('2026-11-01', -20000), g('2026-12-01', -5000)];

/** The year's months, after the check that every closing is the one before it plus the change. */
function shown(
  year: number,
  groups: readonly MonthTotalsGroup[],
  first: AccountFirstCount | null,
  today = '2026-12-26',
) {
  const months = accountYearMonths({ year, today: day(today), groups, count: first });
  const opening = accountYearOpening(year, groups, first);
  let before = opening;
  for (const row of months) {
    if (typeof before === 'number' && typeof row.change === 'number') {
      expect(row.closing).toBe(before + row.change);
    } else expect(row.closing).toBe(TOO_LARGE);
    before = row.closing;
  }
  return { opening, months, closings: months.map((m) => m.closing) };
}

/** What the Account's balance is: every group, signed. */
const balanceOf = (groups: readonly MonthTotalsGroup[]) =>
  groups.reduce(
    (sum, group) => sum + (group.direction === 'outflow' ? -1 : 1) * Number(group.amount),
    0,
  );

describe('accountYearMonths with a first count', () => {
  const groups = [...spent, fix('2026-12-01', 100000), fix('2026-12-01', 35000)];

  it('holds the sum of the first counted day from the start: two corrections', () => {
    const { opening, months, closings } = shown(2026, groups, count('2026-12-26', 135000));
    expect(opening).toBe(135000);
    expect(closings.slice(-3)).toEqual([125000, 105000, 100000]);
    expect(months.slice(-3).map((m) => m.change)).toEqual([-10000, -20000, -5000]);
    expect(months[9]?.note).toBe('first-activity');
    expect(accountYearStats(months, opening)).toMatchObject({
      opened: 135000,
      ytdChange: -35000,
    });
  });

  it("leaves today's balance as the sum of every Entry", () => {
    const { closings } = shown(2026, groups, count('2026-12-26', 135000));
    expect(closings.at(-1)).toBe(balanceOf(groups));
  });

  it('keeps the closing of the month that holds the first count', () => {
    const later = [...spent, fix('2026-11-01', 100000), g('2026-12-01', 700)];
    const old = shown(2026, later, null).closings;
    const counted = shown(2026, later, count('2026-11-10', 100000)).closings;
    expect(counted.slice(-2)).toEqual(old.slice(-2));
    expect(counted[9]).toBe(90000);
  });

  it('keeps a correction later in the same month, and one in a later month, as a movement', () => {
    const later = [
      g('2026-03-01', -100),
      fix('2026-03-01', 1000),
      fix('2026-03-01', 50),
      fix('2026-05-01', 7),
    ];
    const { opening, months } = shown(2026, later, count('2026-03-02', 1000));
    expect(opening).toBe(1000);
    expect(months[2]?.change).toBe(-50);
    expect(months[4]?.change).toBe(7);
    expect(months.at(-1)?.closing).toBe(957);
  });

  it('opens a year before the first count with it', () => {
    const later = [g('2025-06-01', -200), fix('2026-02-01', 1000)];
    const { opening, closings } = shown(2025, later, count('2026-02-05', 1000));
    expect(opening).toBe(1000);
    expect(closings[4]).toBe(1000);
    expect(closings.at(-1)).toBe(800);
    expect(shown(2026, later, count('2026-02-05', 1000)).opening).toBe(800);
  });

  it('counts a first count of an earlier year once', () => {
    const later = [fix('2025-02-01', 1000), g('2026-01-01', 5)];
    const { opening, closings } = shown(2026, later, count('2025-02-05', 1000));
    expect(opening).toBe(1000);
    expect(closings.at(-1)).toBe(1005);
  });

  it('counts back from a negative first count, as on a credit card', () => {
    const card = [g('2026-10-01', -3000), fix('2026-12-01', -20000)];
    const { opening, closings } = shown(2026, card, count('2026-12-26', -20000));
    expect(opening).toBe(-20000);
    expect(closings.slice(-3)).toEqual([-23000, -23000, -23000]);
  });

  it('is as before with no correction', () => {
    const { opening, closings } = shown(2026, spent, null);
    expect(opening).toBe(0);
    expect(closings.slice(-3)).toEqual([-10000, -30000, -35000]);
  });

  it('is too large everywhere when the first count is', () => {
    const { opening, months } = shown(2026, groups, count('2026-12-26', TOO_LARGE));
    expect(opening).toBe(TOO_LARGE);
    expect(months.every((m) => m.closing === TOO_LARGE)).toBe(true);
    expect(months[11]?.change).toBe(TOO_LARGE);
    expect(months[10]?.change).toBe(-20000);
  });
});
