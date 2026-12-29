import {
  type Account,
  accountLabels,
  type Book,
  type Category,
  categoryPathLabel,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  ENTRY_STATUS_LABELS,
  type EntryId,
  formatDayHeader,
  labelFor,
  pairTransferRows,
  type TotalAmount,
} from '@/domain';

import type { CalendarPageData, DayCellData } from './calendar-month';

/** One row of the day card: a Posted, Skipped or Planned Entry; a Transfer is one row. */
export interface DayRowData {
  readonly key: string;
  /** The Entry the row shows: the From half of a Transfer. */
  readonly entry: Entry;
  /** The stored Entry a tap opens (a Planned item points at its stored waiting row). */
  readonly openId: EntryId;
  readonly accountName: string;
  readonly categoryName: string | null;
  readonly pair: { fromName: string; toName: string } | null;
  readonly tag: 'Planned' | typeof ENTRY_STATUS_LABELS.skipped | null;
}

/** The selected day: its date, Realized totals in the chosen currency and every row. */
export interface DayCardData {
  readonly date: CivilDate;
  readonly label: string;
  readonly currency: CurrencyCode | null;
  readonly income: TotalAmount | null;
  readonly spending: TotalAmount | null;
  readonly rows: readonly DayRowData[];
}

/** The Calendar page data plus the selected day's card. */
export type CalendarDayPage = CalendarPageData & {
  readonly day: DayCardData;
  readonly books: readonly Book[];
};

interface DayInput {
  date: CivilDate;
  today: CivilDate;
  cell: DayCellData | null;
  currency: CurrencyCode | null;
  /** The month's Posted and Skipped rows. */
  rows: readonly Entry[];
  waiting: readonly Entry[];
  categories: readonly Category[];
  accounts: readonly Account[];
}

/** A Transfer's From half stands for the pair; other rows stand for themselves. */
function representatives(rows: readonly Entry[]): Entry[] {
  return pairTransferRows(rows).map((row) => (row.type === 'transfer' ? row.from : row.entry));
}

/** What the day card shows for `date`; Skipped rows are listed and labelled but never counted. */
export function buildDay(input: DayInput): DayCardData {
  const { date, cell, currency } = input;
  const labels = accountLabels(input.accounts);
  const rowFor = (
    entry: Entry,
    halves: readonly Entry[],
    openId: EntryId,
    tag: DayRowData['tag'],
  ): DayRowData => {
    const to =
      entry.transferGroup === null
        ? undefined
        : halves.find((half) => half.transferGroup === entry.transferGroup && half.id !== entry.id);
    return {
      key: `${tag ?? 'posted'}-${entry.id}`,
      entry,
      openId,
      accountName: labelFor(entry.accountId, labels),
      categoryName: categoryPathLabel(entry.categoryId, entry.subcategoryId, input.categories),
      pair:
        to === undefined
          ? null
          : { fromName: labelFor(entry.accountId, labels), toName: labelFor(to.accountId, labels) },
      tag,
    };
  };
  const day = input.rows.filter((row) => row.occurredOn === date);
  const posted = day.filter((row) => row.status === 'posted');
  const skipped = day.filter((row) => row.status === 'skipped');
  const plannedIds = new Set<EntryId>((cell?.planned ?? []).map((item) => item.id));
  const planned = input.waiting.filter((entry) => plannedIds.has(entry.id));
  return {
    date,
    label: formatDayHeader(date, input.today),
    currency,
    income: cell?.income ?? null,
    spending: cell?.spending ?? null,
    rows: [
      ...representatives(posted).map((e) => rowFor(e, posted, e.id, null)),
      ...representatives(planned).map((e) =>
        rowFor({ ...e, occurredOn: date, dueOn: date }, input.waiting, e.id, 'Planned'),
      ),
      ...representatives(skipped).map((e) => rowFor(e, skipped, e.id, ENTRY_STATUS_LABELS.skipped)),
    ],
  };
}
