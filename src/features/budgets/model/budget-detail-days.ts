import {
  type Account,
  type Category,
  type CivilDate,
  type Entry,
  formatDayHeader,
  groupByDay,
  type NamedEntry,
  namedEntryBuilder,
} from '@/domain';

/** One Entry of a day group, with the names its row shows. */
export type CountedRow = NamedEntry;

export interface CountedDay {
  readonly date: CivilDate;
  readonly label: string;
  readonly rows: readonly CountedRow[];
}

/** The counted Entries grouped by day, newest first, each with its Account and Category names. */
export function countedDays(
  entries: readonly Entry[],
  accounts: readonly Account[],
  categories: readonly Category[],
  today: CivilDate,
): CountedDay[] {
  const named = namedEntryBuilder(accounts, categories);
  return groupByDay(entries, (entry): readonly [Entry] => [entry], false).map((day) => ({
    date: day.date,
    label: formatDayHeader(day.date, today),
    rows: day.items.map(named),
  }));
}
