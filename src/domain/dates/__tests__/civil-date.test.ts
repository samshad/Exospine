import { describe, expect, it } from 'vitest';
import {
  addDays,
  civilDate,
  civilDateParts,
  compareCivilDates,
  daysBetween,
  isWithin,
  parseCivilDate,
  type CivilDate,
} from '../civil-date';

function d(text: string): CivilDate {
  const r = parseCivilDate(text);
  if (!r.ok) throw new Error(`bad fixture ${text}`);
  return r.value;
}

describe('parseCivilDate', () => {
  it('accepts a valid YYYY-MM-DD date', () => {
    expect(parseCivilDate('2026-03-03')).toEqual({ ok: true, value: '2026-03-03' });
  });

  it.each([
    '2026-02-30',
    '2026-13-01',
    '2026-00-10',
    '2026-04-31',
    '2025-02-29',
    '2026-3-3',
    '',
    ' 2026-03-03',
    '26-03-03',
    '2026-03-03T00:00',
  ])('refuses %j', (text) => {
    expect(parseCivilDate(text)).toEqual({ ok: false, error: 'invalid-date' });
  });

  it('accepts 29 February in a leap year only', () => {
    expect(parseCivilDate('2028-02-29').ok).toBe(true);
    expect(parseCivilDate('2100-02-29').ok).toBe(false);
    expect(parseCivilDate('2000-02-29').ok).toBe(true);
  });
});

describe('civilDate and civilDateParts', () => {
  it('builds a padded date from parts and reads them back', () => {
    const r = civilDate(2026, 3, 4);
    expect(r).toEqual({ ok: true, value: '2026-03-04' });
    expect(civilDateParts(d('2026-03-04'))).toEqual({ year: 2026, month: 3, day: 4 });
  });

  it('refuses impossible and non-integer parts', () => {
    expect(civilDate(2026, 2, 30)).toEqual({ ok: false, error: 'invalid-date' });
    expect(civilDate(2026, 1.5, 1).ok).toBe(false);
    expect(civilDate(10000, 1, 1).ok).toBe(false);
  });
});

describe('compareCivilDates', () => {
  it('orders dates and sorts with it', () => {
    expect(compareCivilDates(d('2026-03-03'), d('2026-03-04'))).toBe(-1);
    expect(compareCivilDates(d('2027-01-01'), d('2026-12-31'))).toBe(1);
    expect(compareCivilDates(d('2026-03-03'), d('2026-03-03'))).toBe(0);
    const sorted = [d('2026-12-01'), d('2025-01-31'), d('2026-02-01')].sort(compareCivilDates);
    expect(sorted).toEqual(['2025-01-31', '2026-02-01', '2026-12-01']);
  });
});

describe('addDays', () => {
  it.each([
    ['2026-01-31', 1, '2026-02-01'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2026-02-28', 1, '2026-03-01'],
    ['2028-03-01', -1, '2028-02-29'],
    ['2027-01-01', -1, '2026-12-31'],
    ['2026-03-03', 0, '2026-03-03'],
    ['2026-01-01', 365, '2027-01-01'],
    ['2028-01-01', 366, '2029-01-01'],
    ['2026-03-03', -63, '2025-12-30'],
  ])('%s + %i = %s', (start, days, expected) => {
    expect(addDays(d(start), days)).toBe(expected);
  });

  it('reaches the first and last valid days', () => {
    expect(addDays(d('0000-01-02'), -1)).toBe('0000-01-01');
    expect(addDays(d('9999-12-30'), 1)).toBe('9999-12-31');
  });

  it('refuses a result outside years 0000 to 9999', () => {
    expect(() => addDays(d('0000-01-01'), -1)).toThrow(RangeError);
    expect(() => addDays(d('9999-12-31'), 1)).toThrow(RangeError);
    expect(() => addDays(d('2026-03-03'), 10_000_000)).toThrow(RangeError);
  });

  it('refuses a day count that is not a whole number', () => {
    expect(() => addDays(d('2026-03-03'), 1.5)).toThrow(RangeError);
    expect(() => addDays(d('2026-03-03'), Number.NaN)).toThrow(RangeError);
    expect(() => addDays(d('2026-03-03'), Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe('isWithin', () => {
  it('is inclusive at both ends', () => {
    const from = d('2026-03-01');
    const to = d('2026-03-31');
    expect(isWithin(d('2026-03-01'), from, to)).toBe(true);
    expect(isWithin(d('2026-03-31'), from, to)).toBe(true);
    expect(isWithin(d('2026-02-28'), from, to)).toBe(false);
    expect(isWithin(d('2026-04-01'), from, to)).toBe(false);
  });
});

describe('daysBetween', () => {
  it('counts whole days between two dates across a month and year end', () => {
    expect(daysBetween(d('2026-12-25'), d('2027-01-08'))).toBe(14);
    expect(daysBetween(d('2026-01-31'), d('2026-03-01'))).toBe(29);
    expect(daysBetween(d('2026-05-05'), d('2026-05-05'))).toBe(0);
    expect(daysBetween(d('2026-05-05'), d('2026-05-01'))).toBe(-4);
  });
});
