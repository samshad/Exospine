import { civilDateParts, type CivilDate } from '../dates/civil-date';
import type { Entry } from '../entries/entry';

/** What a user picks when they move the date of a waiting Repeating or Subscription Entry. */
export type MoveAnswer = 'only-this' | 'this-and-later';

/** The first day of a month whose Series day is kept, so a 31st is not lost in a short month. */
const FIRST_KEPT_DAY = 29;

/** Whether the row repeats in a Series: Repeating or Subscription (Upcoming does not). */
export function repeatsInSeries(row: Pick<Entry, 'scheduleKind'>): boolean {
  return row.scheduleKind === 'repeating' || row.scheduleKind === 'subscription';
}

/** The Series day of a Series starting on `date`: kept only for a 29th to 31st. */
export function seriesDayOf(date: CivilDate): number | null {
  const { day } = civilDateParts(date);
  return day >= FIRST_KEPT_DAY ? day : null;
}

/**
 * Whether moving the date of the stored Entry asks "Move which ones?": it is waiting, repeats
 * (Repeating or Subscription) and the date really changed (02 §4.10.8).
 */
export function needsMoveQuestion(stored: Entry | null, date: CivilDate): boolean {
  if (stored?.status !== 'scheduled') return false;
  return repeatsInSeries(stored) && date !== stored.dueOn;
}

/**
 * The date fields after a move. Upcoming, or "Only this one": this occurrence is due on `date`
 * and the Series keeps its own date, so the next one stays where it was (story 28). "This and
 * later ones": the Series date and day follow `date`, a 29th to 31st kept as the Series day.
 */
export function rescheduleFields(
  stored: Entry,
  date: CivilDate,
  answer: MoveAnswer | null,
): Pick<Entry, 'dueOn' | 'seriesOn' | 'seriesDay'> {
  if (stored.scheduleKind === 'upcoming') {
    return { dueOn: date, seriesOn: stored.seriesOn, seriesDay: stored.seriesDay };
  }
  if (answer === 'this-and-later') {
    return { dueOn: date, seriesOn: date, seriesDay: seriesDayOf(date) };
  }
  // The Series date is pinned: a row with no Series date counts from its Due date, which moves.
  return { dueOn: date, seriesOn: stored.seriesOn ?? stored.dueOn, seriesDay: stored.seriesDay };
}
