import { describe, expect, it } from 'vitest';
import {
  budgetEnded,
  budgetSpan,
  currentPeriodIndex,
  isOpenEndedPeriod,
  LAST_CIVIL_DATE,
  periodAt,
  periodIndexOf,
  type Budget,
} from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';

type Schedule = Pick<Budget, 'periodUnit' | 'periodLength' | 'startDate' | 'endDate'>;

const sched = (
  periodUnit: Schedule['periodUnit'],
  periodLength: number,
  start: string,
  end: string | null = null,
): Schedule => ({
  periodUnit,
  periodLength,
  startDate: day(start),
  endDate: end === null ? null : day(end),
});

const span = (budget: Schedule, k: number) => {
  const period = periodAt(budget, k);
  return period === null ? null : [period.from, period.to];
};

describe('periodAt (story 23)', () => {
  it('steps monthly from Jan 31 back to the 31st, through a leap year', () => {
    const b = sched('monthly', 1, '2023-12-31');
    expect(span(b, 0)).toEqual([day('2023-12-31'), day('2024-01-30')]);
    expect(span(b, 1)).toEqual([day('2024-01-31'), day('2024-02-28')]);
    expect(span(b, 2)).toEqual([day('2024-02-29'), day('2024-03-30')]);
    expect(span(b, 3)?.[0]).toBe(day('2024-03-31'));
    expect(span(b, 4)?.[0]).toBe(day('2024-04-30'));
    expect(span(b, 5)?.[0]).toBe(day('2024-05-31'));
  });

  it('starts Feb 28 (29 in a leap year) then Mar 31 from a Jan 31 start', () => {
    const plain = sched('monthly', 1, '2025-01-31');
    expect([1, 2, 3].map((k) => periodAt(plain, k)?.from)).toEqual([
      day('2025-02-28'),
      day('2025-03-31'),
      day('2025-04-30'),
    ]);
    const leap = sched('monthly', 1, '2024-01-31');
    expect(periodAt(leap, 1)?.from).toBe(day('2024-02-29'));
    expect(periodAt(leap, 2)?.from).toBe(day('2024-03-31'));
  });

  it('steps weekly and every 2 weeks', () => {
    expect(span(sched('weekly', 1, '2026-01-05'), 1)).toEqual([
      day('2026-01-12'),
      day('2026-01-18'),
    ]);
    const b = sched('weekly', 2, '2026-01-05');
    expect(span(b, 0)).toEqual([day('2026-01-05'), day('2026-01-18')]);
    expect(span(b, 1)).toEqual([day('2026-01-19'), day('2026-02-01')]);
  });

  it('steps daily by the repeat length', () => {
    const b = sched('daily', 3, '2026-02-27');
    expect(span(b, 0)).toEqual([day('2026-02-27'), day('2026-03-01')]);
    expect(span(b, 1)).toEqual([day('2026-03-02'), day('2026-03-04')]);
  });

  it('steps yearly from Feb 29 and every 3 months of length', () => {
    const y = sched('yearly', 1, '2024-02-29');
    expect(span(y, 0)).toEqual([day('2024-02-29'), day('2025-02-27')]);
    expect(periodAt(y, 1)?.from).toBe(day('2025-02-28'));
    expect(periodAt(y, 4)?.from).toBe(day('2028-02-29'));
    expect(periodAt(sched('monthly', 3, '2026-01-31'), 1)?.from).toBe(day('2026-04-30'));
  });

  it('is one period for a one-time range and one open period for an ongoing one', () => {
    const once = sched('custom', 1, '2026-03-01', '2026-03-31');
    expect(span(once, 0)).toEqual([day('2026-03-01'), day('2026-03-31')]);
    expect(periodAt(once, 1)).toBeNull();
    const ongoing = sched('custom', 1, '2026-03-01');
    expect(span(ongoing, 0)).toEqual([day('2026-03-01'), LAST_CIVIL_DATE]);
    expect(periodAt(ongoing, 1)).toBeNull();
  });

  it('cuts the last period at the end date and has none after it', () => {
    const b = sched('monthly', 1, '2026-01-01', '2026-03-20');
    expect(span(b, 2)).toEqual([day('2026-03-01'), day('2026-03-20')]);
    expect(periodAt(b, 3)).toBeNull();
  });

  it('has no period for a bad index', () => {
    const b = sched('monthly', 1, '2026-01-01');
    expect(periodAt(b, -1)).toBeNull();
    expect(periodAt(b, 1.5)).toBeNull();
    expect(periodAt(b, 100000)).toBeNull();
  });

  it('runs a repeating Budget with no end to the last civil date', () => {
    const b = sched('yearly', 1, '9998-06-01');
    expect(span(b, 1)).toEqual([day('9999-06-01'), LAST_CIVIL_DATE]);
    expect(periodAt(b, 2)).toBeNull();
    expect(periodAt(sched('daily', 1, '9999-12-30'), 1)?.to).toBe(LAST_CIVIL_DATE);
    expect(periodAt(sched('daily', 1, '9999-12-30'), 2)).toBeNull();
  });
});

describe('periodIndexOf (stories 56 to 58)', () => {
  const budgets = [
    sched('monthly', 1, '2023-12-31'),
    sched('monthly', 2, '2024-01-31'),
    sched('weekly', 2, '2026-01-05'),
    sched('daily', 3, '2026-02-27'),
    sched('yearly', 1, '2024-02-29'),
  ];

  it.each(budgets.map((b, i) => [i, b] as const))(
    'finds each period by its first and last day (%i)',
    (_, b) => {
      for (let k = 0; k < 30; k += 1) {
        const period = periodAt(b, k);
        expect(period).not.toBeNull();
        expect(periodIndexOf(b, period?.from ?? b.startDate)).toBe(k);
        expect(periodIndexOf(b, period?.to ?? b.startDate)).toBe(k);
      }
    },
  );

  it('is null before the start and after the end date', () => {
    const b = sched('monthly', 1, '2026-02-01', '2026-04-10');
    expect(periodIndexOf(b, day('2026-01-31'))).toBeNull();
    expect(periodIndexOf(b, day('2026-04-10'))).toBe(2);
    expect(periodIndexOf(b, day('2026-04-11'))).toBeNull();
  });

  it('reads a custom range as period 0', () => {
    const once = sched('custom', 1, '2026-03-01', '2026-03-31');
    expect(periodIndexOf(once, day('2026-03-15'))).toBe(0);
    expect(periodIndexOf(once, day('2026-04-01'))).toBeNull();
    expect(periodIndexOf(sched('custom', 1, '2026-03-01'), day('9999-12-31'))).toBe(0);
  });
});

describe('currentPeriodIndex and budgetEnded (stories 57, 58)', () => {
  const monthly = sched('monthly', 1, '2026-01-01');

  it('is the period holding today', () => {
    expect(currentPeriodIndex(monthly, day('2026-03-15'))).toBe(2);
  });

  it('shows the first period before the start', () => {
    expect(currentPeriodIndex(monthly, day('2025-06-01'))).toBe(0);
    expect(budgetEnded(monthly, day('2025-06-01'))).toBe(false);
  });

  it('shows the last period after the end date and says the Budget ended', () => {
    const b = sched('monthly', 1, '2026-01-01', '2026-03-20');
    expect(currentPeriodIndex(b, day('2026-06-01'))).toBe(2);
    expect(budgetEnded(b, day('2026-03-20'))).toBe(false);
    expect(budgetEnded(b, day('2026-03-21'))).toBe(true);
  });

  it('ends a one-time Budget the day after its end and never ends an ongoing one', () => {
    const once = sched('custom', 1, '2026-03-01', '2026-03-31');
    expect(currentPeriodIndex(once, day('2026-05-01'))).toBe(0);
    expect(budgetEnded(once, day('2026-03-31'))).toBe(false);
    expect(budgetEnded(once, day('2026-04-01'))).toBe(true);
    expect(budgetEnded(sched('custom', 1, '2026-03-01'), day('9999-12-31'))).toBe(false);
    expect(budgetEnded(monthly, day('9999-12-31'))).toBe(false);
  });
});

describe('budgetSpan', () => {
  it('runs from the start date to the end date, or to the last civil date with no end', () => {
    expect(budgetSpan(sched('monthly', 1, '2026-01-01', '2026-03-20'))).toEqual({
      from: day('2026-01-01'),
      to: day('2026-03-20'),
    });
    expect(budgetSpan(sched('monthly', 1, '2026-01-01'))).toEqual({
      from: day('2026-01-01'),
      to: LAST_CIVIL_DATE,
    });
  });
});

describe('isOpenEndedPeriod', () => {
  it('is true only for a period of a Budget with no end date', () => {
    const open = (b: Schedule) => {
      const period = periodAt(b, 0);
      if (period === null) throw new Error('no period');
      return isOpenEndedPeriod(period);
    };
    expect(open(sched('custom', 1, '2026-01-01'))).toBe(true);
    expect(open(sched('monthly', 1, '2026-01-01'))).toBe(false);
    expect(open(sched('custom', 1, '2026-01-01', '2026-03-01'))).toBe(false);
  });
});
