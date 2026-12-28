import { describe, expect, it } from 'vitest';
import {
  type Entry,
  isCountedCost,
  type MinorUnits,
  minorUnits,
  nextYearRange,
  next12MonthsAmount,
  occurrencesIn12Months,
  seriesTotals,
  sumTotals,
} from '../..';
import { day, standardEntry } from '../../__tests__/standard-entry-fixtures';

const m = (n: number): MinorUnits => {
  const r = minorUnits(n);
  if (!r.ok) throw new Error('fixture');
  return r.value;
};

function series(over: Partial<Entry>): Entry {
  return standardEntry({
    status: 'scheduled',
    scheduleKind: 'subscription',
    direction: 'outflow',
    dueOn: day('2027-02-01'),
    repeatEvery: 1,
    repeatUnit: 'monthly',
    amount: m(1000),
    ...over,
  });
}

const today = day('2027-02-01');

describe('nextYearRange (O4)', () => {
  it('runs from today to the day before the same date next year', () => {
    expect(nextYearRange(today)).toEqual({ from: day('2027-02-01'), to: day('2028-01-31') });
  });
});

describe('occurrencesIn12Months (story 94)', () => {
  it('counts a monthly Series 12 times, the stored one included', () => {
    expect(occurrencesIn12Months(series({}), today)).toBe(12);
  });

  it('leaves out a stored overdue date and keeps the later ones', () => {
    expect(occurrencesIn12Months(series({ dueOn: day('2027-01-15') }), today)).toBe(12);
  });

  it('stops at the end date', () => {
    expect(occurrencesIn12Months(series({ repeatEndOn: day('2027-04-15') }), today)).toBe(3);
  });

  it('counts a bill whose next one is already made only once (#700, L307)', () => {
    const newYear = day('2027-01-01');
    const rent = series({ dueOn: day('2027-01-05') });
    const switched = series({
      dueOn: day('2027-01-31'),
      seriesOn: day('2026-12-05'),
      seriesDay: 5,
      nextOccurrenceCreated: true,
    });
    expect(occurrencesIn12Months(rent, newYear)).toBe(12);
    expect(occurrencesIn12Months(switched, newYear)).toBe(1);
  });

  it('counts a weekly Series by its real dates', () => {
    expect(occurrencesIn12Months(series({ repeatUnit: 'weekly' }), today)).toBe(53);
  });
});

describe('next12MonthsAmount and sumTotals', () => {
  it('multiplies the amount by the occurrences', () => {
    expect(next12MonthsAmount(series({}), today)).toBe(12000);
  });

  it('adds parts', () => {
    expect(sumTotals([100, 250])).toBe(350);
    expect(sumTotals([])).toBe(0);
  });
});

describe('seriesTotals (story 100)', () => {
  it('counts costs only, never an income or a Transfer', () => {
    const rent = series({ amount: m(1000) });
    const pay = series({ direction: 'inflow', amount: m(300000) });
    const transfer = series({ transferGroup: 'g', kind: 'transfer', amount: m(5000) });
    expect(seriesTotals([rent, pay, transfer], today)).toEqual({
      monthly: 1000,
      next12: 12000,
      incomeMonthly: 300000,
    });
  });

  it('leaves a waiting Balance Correction out of the costs: it is never paid (#714)', () => {
    const rent = series({ amount: m(120000) });
    const correction = series({ kind: 'balance-correction', amount: m(5000) });
    expect(seriesTotals([rent, correction], today)).toEqual({
      monthly: 120000,
      next12: 1440000,
      incomeMonthly: 0,
    });
  });

  it('leaves a waiting inflow Balance Correction out of the income (#714)', () => {
    const salary = series({ direction: 'inflow', amount: m(300000) });
    const correction = series({ kind: 'balance-correction', direction: 'inflow', amount: m(5000) });
    expect(seriesTotals([salary, correction], today).incomeMonthly).toBe(300000);
  });

  it('isCountedCost holds only for an outflow that is not a Transfer', () => {
    expect(isCountedCost(series({}))).toBe(true);
    expect(isCountedCost(series({ direction: 'inflow' }))).toBe(false);
    expect(isCountedCost(series({ transferGroup: 'g', kind: 'transfer' }))).toBe(false);
  });

  it('is zero for nothing', () => {
    expect(seriesTotals([], today)).toEqual({ monthly: 0, next12: 0, incomeMonthly: 0 });
  });
});
