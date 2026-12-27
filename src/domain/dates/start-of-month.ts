import type { CivilDate } from './civil-date';
import { periodOf } from './period';

/** The first day of the month holding `date`. */
export function startOfMonth(date: CivilDate): CivilDate {
  return periodOf('month', date).from ?? date;
}
