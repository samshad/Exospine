import {
  addDays,
  civilDate,
  civilDateParts,
  compareCivilDates,
  type CivilDate,
} from './civil-date';

/** `addDays`, or null when the result leaves years 0000 to 9999 (other errors still throw). */
export function dayStep(from: CivilDate, days: number): CivilDate | null {
  try {
    return addDays(from, days);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

/** Months from `from`'s month to `to`'s month (negative when earlier). */
export function monthsBetween(from: CivilDate, to: CivilDate): number {
  const a = civilDateParts(from);
  const b = civilDateParts(to);
  return (b.year - a.year) * 12 + (b.month - a.month);
}

function lastCivilDate(): CivilDate {
  const parsed = civilDate(9999, 12, 31);
  if (!parsed.ok) throw new Error('last-civil-date');
  return parsed.value;
}

/** The last representable civil date: where a Budget with no end date runs to (02 §4.6.5). */
export const LAST_CIVIL_DATE: CivilDate = lastCivilDate();

/** Every Civil Date from `from` to `to`, both included, in order; empty when `to` is before `from`. */
export function daysInRange(from: CivilDate, to: CivilDate): CivilDate[] {
  const days: CivilDate[] = [];
  for (let day = from; compareCivilDates(day, to) <= 0; day = addDays(day, 1)) days.push(day);
  return days;
}
