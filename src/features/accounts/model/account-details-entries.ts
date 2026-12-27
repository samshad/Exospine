import {
  type Category,
  categoryPathLabel,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  formatDayHeader,
  groupByDay,
  type TotalAmount,
} from '@/domain';

/** One calendar day of an Account's Entries with its daily Net movement. */
export interface AccountDayGroup {
  readonly date: CivilDate;
  readonly label: string;
  /** Null while more pages remain (the last day may be incomplete), and on a day of only Transfers (D23). */
  readonly net: TotalAmount | null;
  readonly entries: readonly Entry[];
}

export interface EntryRowPresentation {
  readonly categoryName: string | null;
}

/** Groups newest-first Account Entries by day (groupByDay) under "Today · [date]", "Yesterday · [date]" or [date] headers, with the day's Net in the Account's currency. */
export function buildAccountDayGroups(
  entries: readonly Entry[],
  today: CivilDate,
  currency: CurrencyCode,
  hasMore: boolean,
): AccountDayGroup[] {
  return groupByDay(entries, (entry): readonly [Entry] => [entry], hasMore).map((day) => ({
    date: day.date,
    label: formatDayHeader(day.date, today),
    net: day.nets === null ? null : (day.nets.find((n) => n.currency === currency)?.amount ?? 0),
    entries: day.items,
  }));
}

/** Resolves the secondary label for an EntryRow on Account details; the row's tag is `entryTagLabel`. */
export function entryRowPresentation(
  entry: Entry,
  categories: readonly Category[],
  partnerNames: ReadonlyMap<string, string>,
): EntryRowPresentation {
  if (entry.kind === 'transfer') {
    return {
      categoryName:
        entry.transferGroup === null ? null : (partnerNames.get(entry.transferGroup) ?? null),
    };
  }
  return { categoryName: categoryPathLabel(entry.categoryId, entry.subcategoryId, categories) };
}
