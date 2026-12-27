import type { CivilDate } from '../dates/civil-date';
import { formatDayHeader } from '../dates/date-display';
import type { CurrencyCode } from '../money/currency-code';
import { mainCurrencyFirst } from '../money/currency-order';
import { anyTooLarge } from '../money/total-amount';
import { type DayNet, groupByDay } from './day-groups';
import type { Entry } from './entry';
import type { EntrySort } from './entry-filter';
import type { ListRow } from './transfer-rows';

export type EntryListItem =
  | { type: 'day'; date: CivilDate; label: string; nets: readonly DayNet[] }
  | { type: 'entry'; row: ListRow };

const rowEntries = (row: ListRow): readonly [Entry, ...Entry[]] =>
  row.type === 'transfer' ? [row.from, row.to] : [row.entry];

/** List rows in order. Date sorts put each day under a header with that day's net per currency (`groupByDay`), `main` first; other sorts are one flat list. */
export function buildEntryListItems(
  rows: readonly ListRow[],
  sort: EntrySort,
  today: CivilDate,
  hasMore: boolean,
  main?: CurrencyCode | null,
): EntryListItem[] {
  if (sort !== 'newest' && sort !== 'oldest') return rows.map((row) => ({ type: 'entry', row }));
  return groupByDay(rows, rowEntries, hasMore).flatMap((day): EntryListItem[] => [
    {
      type: 'day',
      date: day.date,
      label: formatDayHeader(day.date, today),
      nets: mainCurrencyFirst(day.nets ?? [], main),
    },
    ...day.items.map((row): EntryListItem => ({ type: 'entry', row })),
  ]);
}

/** True when a day header's Net is too large. */
export function listTooLarge(items: readonly EntryListItem[]): boolean {
  return anyTooLarge(
    items.flatMap((item) => (item.type === 'day' ? item.nets.map((net) => net.amount) : [])),
  );
}
