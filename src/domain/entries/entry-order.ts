import type { CivilDate } from '../dates/civil-date';
import type { UtcMillis } from '../dates/instant';
import type { Entry, EntryId } from './entry';

/** The four list-order keys of an Entry (02 §4.4.14). */
export interface EntryCursor {
  readonly occurredOn: CivilDate;
  /** `timeOfDay`, or -1 for an untimed Entry so it sorts after every timed one that day. */
  readonly timeKey: number;
  readonly createdAt: UtcMillis;
  readonly id: EntryId;
}

export function entryCursorOf(entry: Entry): EntryCursor {
  return {
    occurredOn: entry.occurredOn,
    timeKey: entry.timeOfDay ?? -1,
    createdAt: entry.createdAt,
    id: entry.id,
  };
}

function descending<T extends string | number>(a: T, b: T): number {
  if (a === b) return 0;
  return a > b ? -1 : 1;
}

/** Newest date first, then latest time, then newest created, then id; all descending. Negative when `a` is listed first. */
export function compareEntriesForList(a: Entry, b: Entry): number {
  const x = entryCursorOf(a);
  const y = entryCursorOf(b);
  return (
    descending(x.occurredOn, y.occurredOn) ||
    descending(x.timeKey, y.timeKey) ||
    descending(x.createdAt, y.createdAt) ||
    descending(x.id, y.id)
  );
}
