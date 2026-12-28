import { testBudget } from '@/db/testing/budget-fixture';
import { budgetProgress, type CivilDate } from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  detailBody,
  remainingFigure,
  rangeText,
  shownPeriod,
  stepperOf,
} from '../budget-detail-data';

const day = (text: string) => text as CivilDate;

describe('stepperOf caption', () => {
  const ended = testBudget({ startDate: day('2026-01-01'), endDate: day('2026-03-20') });
  it('reads Current period at offset 0 while the Budget is running', () => {
    const budget = testBudget({ startDate: day('2026-01-01') });
    const today = day('2026-12-12');
    expect(stepperOf(budget, shownPeriod(budget, today, 0), today)?.caption).toBe('Current period');
  });
  it('reads Past period at offset 0 once the Budget has ended (opened from History)', () => {
    const today = day('2026-12-12');
    expect(stepperOf(ended, shownPeriod(ended, today, 0), today)?.caption).toBe('Past period');
  });
});

describe('remainingFigure red', () => {
  const over = (side: 'expense' | 'income') => {
    const budget = testBudget({ side, amount: 1000 as never });
    return remainingFigure(budget, budgetProgress(budget, 1500));
  };
  it('is red only for an Expense Budget', () => {
    expect(over('expense')).toMatchObject({ label: 'Overspent', value: 500, red: true });
    expect(over('income')).toMatchObject({ value: 500, red: false });
  });
  it('paints the hero red only for an Expense Budget too', () => {
    const body = (side: 'expense' | 'income') => {
      const budget = testBudget({ side, amount: 1000 as never, startDate: day('2026-12-01') });
      const period = shownPeriod(budget, day('2026-12-12'), 0).period;
      if (period === null) throw new Error('no period');
      return detailBody({
        budget,
        period,
        today: day('2026-12-12'),
        totals: { realized: 1500, scheduled: 0 },
        display: 'remaining',
        precision: 0,
      });
    };
    expect(body('expense').hero).toMatchObject({ lead: 500, exceeded: true });
    expect(body('income').hero).toMatchObject({ lead: 500, exceeded: false });
  });
  it('draws the bar red only for an Expense Budget at or over its amount', () => {
    const meter = (side: 'expense' | 'income') => {
      const budget = testBudget({ side, amount: 1000 as never, startDate: day('2026-12-01') });
      const period = shownPeriod(budget, day('2026-12-12'), 0).period;
      if (period === null) throw new Error('no period');
      return detailBody({
        budget,
        period,
        today: day('2026-12-12'),
        totals: { realized: 1000, scheduled: 0 },
        display: 'remaining',
        precision: 0,
      });
    };
    expect(meter('expense')).toMatchObject({ band: 'over', warning: true });
    expect(meter('income')).toMatchObject({ band: 'over', warning: false });
  });
});

describe('open-ended ranges', () => {
  it('shows only the start for a Budget with no end', () => {
    const budget = testBudget({ periodUnit: 'custom', startDate: day('2026-01-01') });
    const period = shownPeriod(budget, day('2026-12-12'), 0).period;
    expect(period && rangeText(period)).toBe('From Jan 1, 2026');
  });
});

describe('rangeText with an end', () => {
  const headerOf = (startDate: string, endDate: string) => {
    const budget = testBudget({ startDate: day(startDate), endDate: day(endDate) });
    const period = shownPeriod(budget, day('2026-12-20'), 0).period;
    return period && rangeText(period);
  };
  it('names the one day of a one-day Budget, unlike a Budget with no end', () => {
    expect(headerOf('2026-12-19', '2026-12-19')).toBe('On Dec 19, 2026');
  });
  it('names both days of a longer period', () => {
    expect(headerOf('2026-12-18', '2026-12-19')).toBe('From Dec 18, 2026 – Dec 19, 2026');
  });
});
