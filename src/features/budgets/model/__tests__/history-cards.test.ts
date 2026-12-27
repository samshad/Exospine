import { testBudget } from '@/db/testing/budget-fixture';
import {
  type CivilDate,
  type DayTotal,
  historyPeriods,
  type MinorUnits,
  periodRows,
  type PercentPrecision,
  TOO_LARGE,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { historyCards, historyStep, HISTORY_FIRST_COUNT } from '../history-cards';

const TODAY = '2026-12-12' as CivilDate;
const PRECISION = 0 as PercentPrecision;
const day = (on: string, cents: number): DayTotal => ({
  day: on as CivilDate,
  entries: 1,
  total: cents,
});

function cardsOf(overrides: Parameters<typeof testBudget>[0], days: DayTotal[]) {
  const budget = testBudget({ startDate: '2026-11-01' as CivilDate, ...overrides });
  const periods = historyPeriods(budget, TODAY, HISTORY_FIRST_COUNT);
  return historyCards(budget, periodRows({ budget, periods, days, today: TODAY }), PRECISION);
}

describe('historyCards', () => {
  it('lists the current period first, linked by its offset, with Spent and Remaining', () => {
    const [current, past] = cardsOf({}, [day('2026-12-03', 12000), day('2026-11-10', 70000)]);
    expect(current).toMatchObject({
      to: '/plan/budgets/budget-1?period=0',
      current: true,
      spentLabel: 'Spent',
      spent: 12000,
      remainingLabel: 'Remaining',
      remaining: 48000,
      red: false,
    });
    expect(past).toMatchObject({
      to: '/plan/budgets/budget-1?period=1',
      current: false,
      remainingLabel: 'Overspent',
      remaining: 10000,
      red: true,
    });
  });

  it('says Earned and Exceeded for an Income Budget over its target', () => {
    const [card] = cardsOf({ side: 'income', amount: 10000 as MinorUnits }, [
      day('2026-12-03', 15000),
    ]);
    expect(card).toMatchObject({
      spentLabel: 'Earned',
      remainingLabel: 'Exceeded',
      remaining: 5000,
    });
    expect(card?.meter).toMatchObject({ band: 'over', warning: false });
  });

  it('keeps the over band for an Expense Budget at its amount', () => {
    const [card] = cardsOf({ amount: 10000 as MinorUnits }, [day('2026-12-03', 10000)]);
    expect(card?.meter).toMatchObject({ band: 'over', warning: true });
  });

  it('leaves the meter out when an amount is too large to compare', () => {
    const [card] = cardsOf(
      {},
      [day('2026-12-03', 1)].map((d) => ({ ...d, total: TOO_LARGE })),
    );
    expect(card?.meter).toBeNull();
  });

  it('steps 5 wide and 3 narrow after 12 first', () => {
    expect([HISTORY_FIRST_COUNT, historyStep(true), historyStep(false)]).toEqual([12, 5, 3]);
  });
});
