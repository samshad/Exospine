import { describe, expect, it } from 'vitest';
import { nextDueOn, occurrenceOn, SERIES_PERIOD_CAP, seriesAnchor, type SeriesRule } from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';

function rule(over: Partial<SeriesRule>): SeriesRule {
  return {
    dueOn: day('2027-01-31'),
    repeatEvery: 1,
    repeatUnit: 'monthly',
    repeatEndOn: null,
    seriesOn: null,
    seriesDay: null,
    ...over,
  };
}

describe('seriesAnchor', () => {
  it('is the Series date, or the Due date when the Series date is empty', () => {
    expect(seriesAnchor(rule({ seriesOn: null }))).toBe('2027-01-31');
    expect(seriesAnchor(rule({ seriesOn: day('2027-02-05') }))).toBe('2027-02-05');
    expect(seriesAnchor(rule({ dueOn: null }))).toBeNull();
  });
});

describe('occurrenceOn (stories 13, 14)', () => {
  it('keeps a 31st on the last day of shorter months and back on the 31st', () => {
    const r = rule({});
    const dates = [0, 1, 2, 3, 4].map((n) => occurrenceOn(r, n));
    expect(dates).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
  });

  it('puts the 29th and 30th on the last day of February', () => {
    expect(occurrenceOn(rule({ dueOn: day('2027-01-30') }), 1)).toBe('2027-02-28');
    expect(occurrenceOn(rule({ dueOn: day('2028-01-29') }), 1)).toBe('2028-02-29');
  });

  it('puts a yearly Feb 29 on Feb 28 in common years and Feb 29 in leap years', () => {
    const r = rule({ dueOn: day('2028-02-29'), repeatUnit: 'yearly' });
    expect([0, 1, 2, 3, 4].map((n) => occurrenceOn(r, n))).toEqual([
      '2028-02-29',
      '2029-02-28',
      '2030-02-28',
      '2031-02-28',
      '2032-02-29',
    ]);
  });

  it('counts daily, weekly and every-N steps from the anchor', () => {
    expect(occurrenceOn(rule({ repeatUnit: 'daily', repeatEvery: 10 }), 3)).toBe('2027-03-02');
    expect(occurrenceOn(rule({ repeatUnit: 'weekly', repeatEvery: 2 }), 2)).toBe('2027-02-28');
    expect(occurrenceOn(rule({ repeatUnit: 'monthly', repeatEvery: 3 }), 1)).toBe('2027-04-30');
  });

  it('keeps the Series day when the anchor itself sits on a short month end (story 29)', () => {
    const r = rule({ dueOn: day('2027-02-28'), seriesOn: day('2027-02-28'), seriesDay: 31 });
    expect([0, 1, 2].map((n) => occurrenceOn(r, n))).toEqual([
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });

  it('gives a monthly 31st Feb 29 in 2028, and no month after year 9999', () => {
    const r = rule({ dueOn: day('2028-01-31') });
    expect([1, 2].map((n) => occurrenceOn(r, n))).toEqual(['2028-02-29', '2028-03-31']);
    const last = rule({ dueOn: day('9999-11-30') });
    expect([1, 2].map((n) => occurrenceOn(last, n))).toEqual(['9999-12-30', null]);
  });

  it('has no date without a repeat or anchor, or past year 9999', () => {
    expect(occurrenceOn(rule({ repeatEvery: null }), 1)).toBeNull();
    expect(occurrenceOn(rule({ repeatUnit: null }), 1)).toBeNull();
    expect(occurrenceOn(rule({ dueOn: null }), 0)).toBeNull();
    expect(occurrenceOn(rule({ dueOn: day('9999-06-01'), repeatUnit: 'yearly' }), 1)).toBeNull();
    expect(occurrenceOn(rule({ dueOn: day('9999-12-30'), repeatUnit: 'daily' }), 5)).toBeNull();
  });
});

describe('nextDueOn', () => {
  it('is the first occurrence strictly after the given date', () => {
    const r = rule({});
    expect(nextDueOn(r, day('2027-01-31'))).toBe('2027-02-28');
    expect(nextDueOn(r, day('2027-02-28'))).toBe('2027-03-31');
    expect(nextDueOn(r, day('2027-02-10'))).toBe('2027-02-28');
    expect(nextDueOn(r, day('2026-12-01'))).toBe('2027-01-31');
  });

  it('counts from the Series anchor after an "Only this one" move earlier or later (story 28)', () => {
    const feb5 = { dueOn: day('2027-01-30'), seriesOn: day('2027-02-05'), seriesDay: 5 };
    expect(nextDueOn(rule(feb5), day('2027-02-05'))).toBe('2027-03-05');
    const later = { dueOn: day('2027-02-08'), seriesOn: day('2027-02-05'), seriesDay: 5 };
    expect(nextDueOn(rule(later), day('2027-02-05'))).toBe('2027-03-05');
  });

  it('moves the whole Series with "This and later ones" (story 29)', () => {
    const moved = rule({ dueOn: day('2027-03-31'), seriesOn: day('2027-03-31'), seriesDay: 31 });
    expect(nextDueOn(moved, day('2027-03-31'))).toBe('2027-04-30');
    expect(nextDueOn(moved, day('2027-04-30'))).toBe('2027-05-31');
  });

  it('stops after the end date, which itself still counts', () => {
    const r = rule({ repeatEndOn: day('2027-03-31') });
    expect(nextDueOn(r, day('2027-02-28'))).toBe('2027-03-31');
    expect(nextDueOn(r, day('2027-03-31'))).toBeNull();
  });

  it('is null without a repeat', () => {
    expect(nextDueOn(rule({ repeatEvery: null, repeatUnit: null }), day('2027-01-01'))).toBeNull();
  });

  it('skips far ahead without stepping one by one, and stops at the step cap', () => {
    const daily = rule({ dueOn: day('2027-01-01'), repeatUnit: 'daily' });
    expect(nextDueOn(daily, day('2030-06-15'))).toBe('2030-06-16');
    expect(SERIES_PERIOD_CAP).toBe(3660);
    const last = occurrenceOn(daily, SERIES_PERIOD_CAP);
    const before = occurrenceOn(daily, SERIES_PERIOD_CAP - 1);
    if (last === null || before === null) throw new Error('fixture');
    expect(nextDueOn(daily, before)).toBe(last);
    expect(nextDueOn(daily, last)).toBeNull();
    expect(nextDueOn(daily, day('2060-01-01'))).toBeNull();
  });
});
