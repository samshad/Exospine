import type { LoadStatus } from '@/shared/lib/load-status';
import {
  daysInRange,
  countableEntries,
  type CivilDate,
  type CurrencyCode,
  type Category,
  type DateRange,
  type Entry,
  type EntryId,
  incomeExpenseTotals,
  isWithin,
  mainCurrencyFirst,
  mayHaveSchedule,
  pairTransferRows,
  periodOf,
  projectSeries,
  type TotalAmount,
  weekdayOf,
} from '@/domain';

/** A waiting occurrence on a day: stored (its own date) or projected (a later date of its Series). */
export interface PlannedItem {
  /** The stored waiting Entry a tap opens; a projected date points at its Series' stored occurrence. */
  readonly id: EntryId;
  readonly title: string;
}

/** What one day of the grid shows. Amounts are Realized and in the selected currency only. */
export interface DayCellData {
  readonly date: CivilDate;
  readonly income: TotalAmount | null;
  readonly spending: TotalAmount | null;
  readonly transfer: boolean;
  readonly foreign: boolean;
  readonly planned: readonly PlannedItem[];
}

export interface MonthModel {
  /** The chips: one per currency, Main Currency first; empty unless the month has more than one. */
  readonly currencies: readonly CurrencyCode[];
  readonly currency: CurrencyCode | null;
  /** The weekday the weeks start on, 0 for Sunday to 6 for Saturday. */
  readonly weekStart: number;
  /** Weeks start on `weekStart`: blanks (null) pad the first and last week. */
  readonly cells: readonly (DayCellData | null)[];
}

/** The first and last day of the month holding `date`. */
export function monthRangeOf(date: CivilDate): DateRange {
  const period = periodOf('month', date);
  return period.kind === 'month' ? { from: period.from, to: period.to } : { from: date, to: date };
}

/** Each waiting occurrence by day, once per Entry and date; a Transfer's two halves count once. */
function plannedByDay(waiting: readonly Entry[], range: DateRange) {
  const byDay = new Map<CivilDate, PlannedItem[]>();
  const currencies = new Set<CurrencyCode>();
  // A waiting Balance Correction is never paid, so no date plans it.
  for (const row of pairTransferRows(waiting.filter((one) => mayHaveSchedule(one.kind)))) {
    // A Transfer is one planned item: its From half, so the id and currency are the outflow side.
    const entry = row.type === 'transfer' ? row.from : row.entry;
    const dates = [
      ...(entry.dueOn !== null && isWithin(entry.dueOn, range.from, range.to) ? [entry.dueOn] : []),
      ...projectSeries(entry, range),
    ];
    for (const date of new Set(dates)) {
      byDay.set(date, [...(byDay.get(date) ?? []), { id: entry.id, title: entry.title }]);
      currencies.add(entry.currency);
    }
  }
  return { byDay, currencies };
}

function groupByDay(rows: readonly Entry[]): Map<CivilDate, Entry[]> {
  const byDay = new Map<CivilDate, Entry[]>();
  for (const row of rows) byDay.set(row.occurredOn, [...(byDay.get(row.occurredOn) ?? []), row]);
  return byDay;
}

/** The column of `date` when weeks start on `weekStart`. */
const columnOf = (date: CivilDate, weekStart: number): number =>
  (weekdayOf(date) - weekStart + 7) % 7;

/** A side with nothing on the day is left out, not shown as zero. */
const nonZero = (amount: TotalAmount | undefined): TotalAmount | null =>
  amount === undefined || amount === 0 ? null : amount;

/**
 * The month grid. `rows` are the month's Posted and Skipped rows, `waiting` the waiting Entries due by the
 * month's end. Planned items never count; Skipped rows never show. `chip` is the chosen currency chip.
 */
export function buildMonth(input: {
  range: DateRange;
  rows: readonly Entry[];
  waiting: readonly Entry[];
  categories: readonly Category[];
  main: CurrencyCode | null;
  chip: CurrencyCode | null;
  /** The weekday the weeks start on, 0 Sunday to 6 Saturday (`weekStartFor` the preference). */
  weekStart: number;
}): MonthModel {
  const { range, main, chip, weekStart } = input;
  const posted = input.rows.filter((row) => row.status === 'posted');
  const planned = plannedByDay(input.waiting, range);
  const used = new Set<CurrencyCode>([...posted.map((row) => row.currency), ...planned.currencies]);
  const currencies = mainCurrencyFirst(
    [...used].map((currency) => ({ currency })),
    main,
  ).map((item) => item.currency);
  const currency = chip !== null && used.has(chip) ? chip : (currencies[0] ?? null);
  const postedByDay = groupByDay(posted);

  const cells: (DayCellData | null)[] = Array.from(
    { length: columnOf(range.from, weekStart) },
    () => null,
  );
  for (const date of daysInRange(range.from, range.to)) {
    const dayRows = postedByDay.get(date) ?? [];
    const totals =
      currency === null
        ? undefined
        : incomeExpenseTotals(
            countableEntries(
              dayRows.filter((row) => row.currency === currency),
              input.categories,
            ),
            'realized',
          ).get(currency);
    cells.push({
      date,
      income: nonZero(totals?.income),
      spending: nonZero(totals?.expense),
      transfer: dayRows.some((row) => row.kind === 'transfer'),
      foreign: dayRows.some((row) => row.currency !== currency),
      planned: planned.byDay.get(date) ?? [],
    });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return { currencies: currencies.length > 1 ? currencies : [], currency, weekStart, cells };
}

/** Everything the Calendar view shows and can do. */
export interface CalendarPageData {
  readonly status: LoadStatus;
  readonly retry: () => void;
  readonly today: CivilDate;
  /** The first day of the month shown. */
  readonly month: CivilDate;
  readonly selected: CivilDate;
  readonly model: MonthModel;
  readonly previousMonth: () => void;
  readonly nextMonth: () => void;
  readonly goToday: () => void;
  /** The first day of the picked month. */
  readonly pickMonth: (month: CivilDate) => void;
  readonly selectDay: (date: CivilDate) => void;
  readonly selectCurrency: (currency: CurrencyCode) => void;
}

/** The day the page selects when none was tapped: today in its own month, else the month's first day. */
export function defaultSelected(month: DateRange, today: CivilDate): CivilDate {
  return isWithin(today, month.from, month.to) ? today : month.from;
}
