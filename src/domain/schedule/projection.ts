import { addDays, compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { DateRange } from '../dates/period';
import type { Entry } from '../entries/entry';
import { nextDueOn, seriesAnchor } from './recurrence';
import { repeatsInSeries } from './reschedule';

/**
 * The later dates of a waiting Repeating or Subscription Entry that fall inside `range`,
 * strictly after its Series anchor, by the Series rule (end date and step cap included).
 * An Upcoming or plain Entry has none (Q15), and neither has one whose next Entry is already made.
 */
export function projectSeries(waiting: Entry, range: DateRange): CivilDate[] {
  if (!repeatsInSeries(waiting) || waiting.nextOccurrenceCreated) return [];
  const anchor = seriesAnchor(waiting);
  if (anchor === null) return [];
  const dates: CivilDate[] = [];
  const dayBefore = addDays(range.from, -1);
  let after = compareCivilDates(anchor, dayBefore) > 0 ? anchor : dayBefore;
  for (let next = nextDueOn(waiting, after); next !== null; next = nextDueOn(waiting, after)) {
    if (compareCivilDates(next, range.to) > 0) break;
    dates.push(next);
    after = next;
  }
  return dates;
}
