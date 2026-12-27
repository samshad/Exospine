import { compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { Entry } from '../entries/entry';

export type WaitingWindow = 'overdue' | 'due-today' | 'due-later';

/** Where a waiting Entry's Due date sits against today (02 §4.10.1). */
export function waitingWindow(dueOn: CivilDate, today: CivilDate): WaitingWindow {
  const order = compareCivilDates(dueOn, today);
  if (order < 0) return 'overdue';
  return order === 0 ? 'due-today' : 'due-later';
}

/** The Due date of a waiting Entry: its `dueOn`, or its date when none is set. */
export const dueDateOf = (entry: Entry): CivilDate => entry.dueOn ?? entry.occurredOn;

/** Due date, then occurred date, then id; negative when `a` is listed first (02 §4.10.1). */
export function compareWaiting(a: Entry, b: Entry): number {
  return (
    compareCivilDates(dueDateOf(a), dueDateOf(b)) ||
    compareCivilDates(a.occurredOn, b.occurredOn) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}
