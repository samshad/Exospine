import { addMonths } from '../dates/add-months';
import {
  civilDateParts,
  compareCivilDates,
  daysBetween,
  type CivilDate,
} from '../dates/civil-date';
import { dayStep, monthsBetween } from '../dates/date-steps';
import { weekOf, type DateRange, type Period } from '../dates/period';
import type { TotalsGroup } from '../entries/filter-totals';
import { compareCurrencyCodes, type CurrencyCode } from '../money/currency-code';
import { calendarSpanOf, spanStart } from './report-span';
import { SHOW_BY, type ReportViewSettings, type ShowBy, type TrendMode } from './report-state';
import {
  reportTotals,
  TOTAL_LINES,
  type TotalLine,
  zeroTotals,
  type ReportTotals,
} from './report-totals';

/** A bucket size: the Show by choices but Auto. */
export type TrendSize = Exclude<ShowBy, 'auto'>;

const SIZES = SHOW_BY.filter((s): s is TrendSize => s !== 'auto');
const MAX_POINTS = 366;

const linesNamed = (...names: readonly TotalLine['line'][]): TotalLine[] =>
  TOTAL_LINES.filter((l) => names.includes(l.line));

const TREND_LINES: Record<
  TrendMode,
  { readonly bars: readonly TotalLine[]; readonly extra: readonly TotalLine[] }
> = {
  'income-expense': { bars: linesNamed('income', 'expense'), extra: [] },
  net: { bars: linesNamed('net'), extra: [] },
  tax: { bars: linesNamed('tax-collected', 'tax-paid'), extra: linesNamed('net-tax') },
};

/** The figures of a Trend mode (D42): the `bars` it draws, and the `extra` ones only its readout, table and file add. */
export const trendLines = (mode: TrendMode) => TREND_LINES[mode];

/** A Trend group: a sum on one date (the day, or the first day of the month). */
export type TrendGroup = TotalsGroup & { readonly on: CivilDate };

/** One bucket's totals; an empty bucket is zero. */
export interface TrendPoint {
  readonly bucket: DateRange;
  readonly totals: ReportTotals;
}

export interface TrendBlock {
  readonly currency: CurrencyCode;
  readonly points: readonly TrendPoint[];
}

/**
 * The dates Trend draws: the resolved period, or for All time the first Posted Entry to the later
 * of today and the last Posted date (D43); null when All time has no Posted Entry.
 */
export function trendRange(
  resolved: Period,
  firstPosted: CivilDate | null,
  lastPosted: CivilDate | null,
  today: CivilDate,
): DateRange | null {
  if (resolved.kind !== 'all-time') return { from: resolved.from, to: resolved.to };
  if (firstPosted === null) return null;
  const latest =
    lastPosted !== null && compareCivilDates(lastPosted, today) > 0 ? lastPosted : today;
  return {
    from: firstPosted,
    to: compareCivilDates(latest, firstPosted) < 0 ? firstPosted : latest,
  };
}

/** How many buckets of `size` the range holds (the first and last may be partial). */
export function bucketCount(range: DateRange, size: TrendSize, weekStart: number): number {
  const { from, to } = range;
  switch (size) {
    case 'day':
      return daysBetween(from, to) + 1;
    case 'week':
      return Math.floor(daysBetween(spanStart(weekOf(from, weekStart), from), to) / 7) + 1;
    case 'month':
      return monthsBetween(from, to) + 1;
    case 'quarter':
      return (
        Math.floor(monthsBetween(spanStart(calendarSpanOf('quarter', from), from), to) / 3) + 1
      );
    case 'year':
      return civilDateParts(to).year - civilDateParts(from).year + 1;
  }
}

/**
 * Auto: up to 31 days by day, up to 6 calendar months by week, up to 3 years by month, up to 10
 * years by quarter, else year.
 */
export function autoShowBy(range: DateRange): TrendSize {
  const { from, to } = range;
  if (daysBetween(from, to) < 31) return 'day';
  const before = (months: number): boolean => compareCivilDates(to, addMonths(from, months)) < 0;
  if (before(6)) return 'week';
  if (before(36)) return 'month';
  if (before(120)) return 'quarter';
  return 'year';
}

/** Auto plus each size that gives 366 points or fewer. */
export function showByChoices(range: DateRange, weekStart: number): ShowBy[] {
  return ['auto', ...SIZES.filter((s) => bucketCount(range, s, weekStart) <= MAX_POINTS)];
}

/** A stored size that gives more than 366 points reads as Auto (the stored value is kept). */
export function effectiveShowBy(
  stored: ReportViewSettings['showBy'],
  range: DateRange,
  weekStart: number,
): ShowBy {
  return stored === 'auto' || bucketCount(range, stored, weekStart) > MAX_POINTS ? 'auto' : stored;
}

/** The size the buckets use: the effective Show by, with Auto turned into the size it picks. */
export function trendSize(
  stored: ReportViewSettings['showBy'],
  range: DateRange,
  weekStart: number,
): TrendSize {
  const shown = effectiveShowBy(stored, range, weekStart);
  return shown === 'auto' ? autoShowBy(range) : shown;
}

function spanOf(size: TrendSize, date: CivilDate, weekStart: number): Period {
  switch (size) {
    case 'day':
      return { kind: 'custom', from: date, to: date };
    case 'week':
      return weekOf(date, weekStart);
    case 'month':
    case 'quarter':
    case 'year':
      return calendarSpanOf(size, date);
  }
}

/** Calendar spans clipped to the range; a week starts on `weekStart`. */
export function trendBuckets(range: DateRange, size: TrendSize, weekStart: number): DateRange[] {
  const buckets: DateRange[] = [];
  let at: CivilDate | null = range.from;
  while (at !== null && compareCivilDates(at, range.to) <= 0) {
    const span = spanOf(size, at, weekStart);
    const start = span.from !== null && compareCivilDates(span.from, at) > 0 ? span.from : at;
    const end = span.to === null || compareCivilDates(span.to, range.to) > 0 ? range.to : span.to;
    buckets.push({ from: start, to: end });
    at = dayStep(end, 1);
  }
  return buckets;
}

/** Tax is a switch: while it is off a stored Tax mode reads as Income & expenses. */
export function effectiveTrendMode(
  stored: ReportViewSettings['trendMode'],
  taxOn: boolean,
): TrendMode {
  return !taxOn && stored === 'tax' ? 'income-expense' : stored;
}

/**
 * One block per currency (A to Z), every bucket present; a bucket with no Entry is zero. A group
 * is in the bucket holding its `on` date; a group dated before the first bucket counts in it (a
 * month read dates a group on its month's first day, before a range that starts mid-month).
 * Totals come from `reportTotals`.
 */
export function trendBlocks(
  groups: readonly TrendGroup[],
  buckets: readonly DateRange[],
): TrendBlock[] {
  const lastBucket = buckets.length - 1;
  const bucketOf = (on: CivilDate): number => {
    const first = buckets[0];
    if (first !== undefined && compareCivilDates(on, first.from) < 0) return 0;
    let low = 0;
    let high = lastBucket;
    while (low <= high) {
      const mid = (low + high) >> 1;
      const bucket = buckets[mid];
      if (bucket === undefined || compareCivilDates(on, bucket.from) < 0) high = mid - 1;
      else if (compareCivilDates(on, bucket.to) > 0) low = mid + 1;
      else return mid;
    }
    return -1;
  };
  const byCurrency = new Map<CurrencyCode, TotalsGroup[][]>();
  for (const group of groups) {
    const at = bucketOf(group.on);
    if (at < 0) continue;
    const parts = byCurrency.get(group.currency) ?? buckets.map(() => []);
    parts[at]?.push(group);
    byCurrency.set(group.currency, parts);
  }
  const currencies = new Set(groups.map((g) => g.currency));
  return [...currencies].sort(compareCurrencyCodes).map((currency) => {
    const parts = byCurrency.get(currency) ?? [];
    return {
      currency,
      points: buckets.map((bucket, i) => ({
        bucket,
        totals:
          reportTotals(parts[i] ?? []).find((t) => t.currency === currency) ?? zeroTotals(currency),
      })),
    };
  });
}

/** How a Trend read is split: by day or by month. */
export type TrendReadSplit = 'day' | 'month';

/** The read behind a size: days for Day and Week, months for the rest. */
export const trendReadSplit = (size: TrendSize): TrendReadSplit =>
  size === 'day' || size === 'week' ? 'day' : 'month';
