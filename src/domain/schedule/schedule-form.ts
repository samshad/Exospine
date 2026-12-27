import { addDays, compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { ScheduleKind } from '../entries/entry';

export type ScheduleChoice = 'none' | ScheduleKind;

export const REPEAT_EVERY_MAX = 1000;

export type ScheduleProblem = 'every' | 'end-before-start' | 'upcoming-not-future';

export interface ScheduleCheckInput {
  readonly choice: ScheduleChoice;
  readonly everyText: string;
  readonly endOn: CivilDate | null;
  readonly date: CivilDate;
  readonly today: CivilDate;
  /** The stored Due date of the Entry being edited; null for a new Entry. */
  readonly storedDueOn: CivilDate | null;
}

function validEvery(text: string): boolean {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return false;
  const n = Number(trimmed);
  return n >= 1 && n <= REPEAT_EVERY_MAX;
}

/**
 * What stops a Schedule from saving. Repeating and Subscription need Every 1 to 1000 and an end
 * date not before the date; Upcoming needs a date after today, only for a new Entry or a changed
 * date, so a stored overdue Upcoming Entry still saves.
 */
export function checkSchedule(input: ScheduleCheckInput): ScheduleProblem[] {
  const { choice, date, today } = input;
  if (choice === 'upcoming') {
    const changed = input.storedDueOn === null || date !== input.storedDueOn;
    return changed && compareCivilDates(date, today) <= 0 ? ['upcoming-not-future'] : [];
  }
  if (choice === 'none') return [];
  const problems: ScheduleProblem[] = [];
  if (!validEvery(input.everyText)) problems.push('every');
  const endsEarly = input.endOn !== null && compareCivilDates(input.endOn, date) < 0;
  if (endsEarly) problems.push('end-before-start');
  return problems;
}

/** Tomorrow when `date` is today or earlier, otherwise `date` (picking "Upcoming" moves it). */
export function upcomingDate(date: CivilDate, today: CivilDate): CivilDate {
  return compareCivilDates(date, today) <= 0 ? addDays(today, 1) : date;
}
