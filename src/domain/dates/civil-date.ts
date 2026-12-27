import { err, ok, type Result } from '../result';

/** A calendar day with no time zone, written `YYYY-MM-DD`. */
export type CivilDate = string & { readonly __brand: 'CivilDate' };

export interface CivilDateParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

const SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_YEAR = 9999;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** The number of days in `month` (1 to 12) of `year`. */
export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

function isValid(year: number, month: number, day: number): boolean {
  return (
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    Number.isInteger(day) &&
    year >= 0 &&
    year <= MAX_YEAR &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month)
  );
}

function format(year: number, month: number, day: number): CivilDate {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${y}-${m}-${dd}` as CivilDate;
}

export function civilDate(
  year: number,
  month: number,
  day: number,
): Result<CivilDate, 'invalid-date'> {
  return isValid(year, month, day) ? ok(format(year, month, day)) : err('invalid-date');
}

export function parseCivilDate(text: string): Result<CivilDate, 'invalid-date'> {
  const match = SHAPE.exec(text);
  if (match === null) return err('invalid-date');
  return civilDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

export function civilDateParts(d: CivilDate): CivilDateParts {
  return {
    year: Number(d.slice(0, 4)),
    month: Number(d.slice(5, 7)),
    day: Number(d.slice(8, 10)),
  };
}

export function compareCivilDates(a: CivilDate, b: CivilDate): -1 | 0 | 1 {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Days since 1970-01-01 (proleptic Gregorian), using integer math only. */
function toDayNumber({ year, month, day }: CivilDateParts): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yearOfEra = y - era * 400;
  const shifted = month > 2 ? month - 3 : month + 9;
  const dayOfYear = Math.floor((153 * shifted + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

function fromDayNumber(dayNumber: number): CivilDateParts {
  const z = dayNumber + 719468;
  const era = Math.floor(z / 146097);
  const dayOfEra = z - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36524) -
      Math.floor(dayOfEra / 146096)) /
      365,
  );
  const dayOfYear =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const shifted = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * shifted + 2) / 5) + 1;
  const month = shifted < 10 ? shifted + 3 : shifted - 9;
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
  return { year, month, day };
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: CivilDate, to: CivilDate): number {
  return toDayNumber(civilDateParts(to)) - toDayNumber(civilDateParts(from));
}

/**
 * Adds (or, when negative, subtracts) whole days across month and year ends.
 * Throws RangeError for a fractional count or a result outside years 0000 to 9999.
 */
export function addDays(d: CivilDate, days: number): CivilDate {
  if (!Number.isInteger(days)) throw new RangeError('days-not-whole');
  const { year, month, day } = fromDayNumber(toDayNumber(civilDateParts(d)) + days);
  if (!isValid(year, month, day)) throw new RangeError('date-out-of-range');
  return format(year, month, day);
}

/** The year and month `n` months after `year`-`month` (negative goes back). */
export function shiftMonth(
  year: number,
  month: number,
  n: number,
): { year: number; month: number } {
  const index = year * 12 + (month - 1) + n;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** The weekday of `d`, 0 for Sunday to 6 for Saturday. */
export function weekdayOf(d: CivilDate): number {
  // 1970-01-01 was a Thursday (4).
  return (((toDayNumber(civilDateParts(d)) + 4) % 7) + 7) % 7;
}

/** True when `d` lies between `from` and `to`, both ends included. */
export function isWithin(d: CivilDate, from: CivilDate, to: CivilDate): boolean {
  return compareCivilDates(d, from) >= 0 && compareCivilDates(d, to) <= 0;
}
