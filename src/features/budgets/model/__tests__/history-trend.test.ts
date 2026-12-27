import { testCategory } from '@/db/testing';
import { testBudget } from '@/db/testing/budget-fixture';
import {
  type CategoryId,
  type CivilDate,
  type DayTotal,
  historyPeriods,
  periodRows,
  TOO_LARGE,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { periodTrend } from '../history-trend';

const TODAY = '2026-12-12' as CivilDate;
const day = (on: string, cents: number): DayTotal => ({
  day: on as CivilDate,
  entries: 1,
  total: cents,
});

function trendOf(
  overrides: Parameters<typeof testBudget>[0],
  days: DayTotal[],
  watchedDays: DayTotal[][] = [],
  watchedColours: (number | null)[] = [],
) {
  const budget = testBudget({ startDate: '2026-10-01' as CivilDate, ...overrides });
  const periods = historyPeriods(budget, TODAY, 12);
  return periodTrend({
    budget,
    rows: periodRows({ budget, periods, days, today: TODAY }),
    watched: watchedDays.map((list, at) => ({
      category: testCategory({
        id: `c${String(at)}` as CategoryId,
        name: `Cat ${String(at)}`,
        colour: watchedColours[at] ?? null,
      }),
      rows: periodRows({ budget, periods, days: list, today: TODAY }),
    })),
    amountText: (amount) => `$${String(amount)}`,
    shortText: (minor) => `s${String(minor)}`,
  });
}

describe('periodTrend', () => {
  it('runs oldest to newest with the limit as the reference and range, amount point names', () => {
    const trend = trendOf({}, [day('2026-10-05', 100), day('2026-12-03', 300)]);
    expect(trend.series).toHaveLength(1);
    expect(trend.series[0]).toMatchObject({ label: 'Spent', points: [100, 0, 300] });
    expect(trend.reference).toEqual({ label: 'Budget limit', value: 60000 });
    expect(trend.axis.names[0]).toBe('Oct 1, 2026 \u2013 Oct 31, 2026, $100');
    expect(trend.axis.labels).toEqual(['Oct 1', 'Nov 1', 'Dec 1']);
    expect(trend.table.columns).toEqual(['Period', 'Spent']);
    expect(trend.table.rows[2]?.cells).toEqual(['Dec 1, 2026 \u2013 Dec 31, 2026', '$300']);
  });

  it('adds a dashed labelled series per watched Category, with its legend and table column (stories 105, 108)', () => {
    const plain = trendOf({}, [day('2026-10-05', 100)]);
    expect(plain.legend).toBe(false);
    const trend = trendOf({}, [day('2026-10-05', 100)], [[day('2026-11-02', 40)], []]);
    expect(trend.legend).toBe(true);
    expect(trend.series.map((line) => line.label)).toEqual(['Spent', 'Cat 0', 'Cat 1']);
    expect(trend.series[1]).toMatchObject({ points: [0, 40, 0], dash: '2 3' });
    expect(trend.series[2]?.dash).toBe('8 3');
    expect(trend.table.columns).toEqual(['Period', 'Spent', 'Cat 0', 'Cat 1']);
    expect(trend.table.rows[1]?.cells).toEqual([
      'Nov 1, 2026 \u2013 Nov 30, 2026',
      '$0',
      '$40',
      '$0',
    ]);
    expect(trend.axis.names[1]).toBe('Nov 1, 2026 \u2013 Nov 30, 2026, $0, Cat 0 $40, Cat 1 $0');
  });

  it('draws each watched series in its Category colour, else the next swatch but Red (§10 item 4)', () => {
    const trend = trendOf({}, [], [[], [], []], [0xff123456, null, null]);
    expect(trend.series.slice(1).map((line) => line.colour)).toEqual([
      '#123456',
      '#2e7d32',
      '#1565c0',
    ]);
  });

  it('colours a bar over its limit for an Expense Budget only', () => {
    const over = [day('2026-10-05', 70000)];
    expect(trendOf({}, over).series[0]?.pointColours[0]).toBe('var(--destructive)');
    const income = trendOf({ side: 'income' }, over);
    expect(income.series[0]?.label).toBe('Earned');
    expect(income.series[0]?.pointColours[0]).toBeUndefined();
  });

  it('leaves a too-large total as a gap', () => {
    const trend = trendOf({}, [{ day: '2026-10-05' as CivilDate, entries: 1, total: TOO_LARGE }]);
    expect(trend.series[0]?.points[0]).toBeNull();
  });
});
