import {
  anyTooLarge,
  barOf,
  calendarSpanOf,
  type CompareLineName,
  type CurrencyCode,
  type DateRange,
  formatLongDate,
  formatPeriodLabel,
  monthDay,
  type ReportTotals,
  type ShowBy,
  showByChoices,
  TAX_WORD,
  TREND_MODES,
  type TrendBlock,
  trendLines,
  type TrendMode,
  type TrendSize,
} from '@/domain';
import { DAY_COLUMN_TEXT, MONTH_TEXT, PERIOD_TEXT, YEAR_TEXT } from '@/shared/lib/common-texts';

import type { ChartFormat, ChartReadoutText } from './account-year-data';
import { LINE_TITLES } from './report-figures';
import { AUTO_TEXT, NET_ONLY_TEXT, QUARTER_TEXT, WEEK_TEXT } from './report-view-texts';
import { INCOME_EXPENSES_MODE_TEXT } from './summary-texts';

/** The bars of one series; `key` names the series for its colour (the View sets it). */
export interface TrendSeries {
  readonly key: CompareLineName;
  readonly label: string;
  readonly points: readonly (number | null)[];
}

/** One currency's chart as numbers and text. */
export interface TrendChart {
  readonly currency: CurrencyCode;
  /** "Income & expenses (CAD)": the chart's name and its table's caption. */
  readonly title: string;
  readonly axis: {
    readonly labels: readonly string[];
    readonly ticks: (value: number) => string;
    readonly names: readonly string[];
    readonly labelStep: number;
  };
  readonly series: readonly TrendSeries[];
  /** The highlighted bucket, else the latest one (structurally a `ChartReadoutValue`). */
  readonly readout: (index: number | null) => ChartReadoutText | null;
  readonly table: {
    readonly columns: readonly string[];
    readonly rows: readonly { readonly key: string; readonly cells: readonly string[] }[];
  };
}

/** What the Trend controls and charts need (rule 15). */
export interface TrendData {
  /** The mode in force: Tax reads as Income & expenses while Tax is off. */
  readonly mode: TrendMode;
  readonly modes: readonly { value: TrendMode; label: string }[];
  /** The Show by select value: a stored size that would draw too many bars reads Auto. */
  readonly showBy: ShowBy;
  readonly showByOptions: readonly { value: ShowBy; label: string }[];
  readonly size: TrendSize;
  readonly blocks: readonly TrendBlock[];
  /** A bar's amount is too large to draw. */
  readonly tooLarge: boolean;
}

const MODE_LABELS: Record<TrendMode, string> = {
  'income-expense': INCOME_EXPENSES_MODE_TEXT,
  net: NET_ONLY_TEXT,
  tax: TAX_WORD,
};

const SIZE_LABELS: Record<ShowBy, string> = {
  auto: AUTO_TEXT,
  day: DAY_COLUMN_TEXT,
  week: WEEK_TEXT,
  month: MONTH_TEXT,
  quarter: QUARTER_TEXT,
  year: YEAR_TEXT,
};

/** The Trend mode choices: Tax only while Tax is on. */
export const trendModeOptions = (taxOn: boolean): { value: TrendMode; label: string }[] =>
  TREND_MODES.filter((mode) => taxOn || mode !== 'tax').map((value) => ({
    value,
    label: MODE_LABELS[value],
  }));

/** The Show by choices for a range: Auto and each size that draws 366 bars or fewer. */
export const showByOptions = (
  range: DateRange,
  weekStart: number,
): { value: ShowBy; label: string }[] =>
  showByChoices(range, weekStart).map((value) => ({ value, label: SIZE_LABELS[value] }));

/** A bucket as the axis says it: a day or a week by its first day, a month, quarter or year by name. */
export function bucketLabel(bucket: DateRange, size: TrendSize): string {
  return size === 'day' || size === 'week'
    ? monthDay(bucket.from)
    : formatPeriodLabel(calendarSpanOf(size, bucket.from));
}

/** A bucket as a screen reader and the readout say it: a day in full, a week as its range. */
function bucketName(bucket: DateRange, size: TrendSize): string {
  if (size === 'day') return formatLongDate(bucket.from);
  if (size === 'week') {
    return formatPeriodLabel({ kind: 'custom', from: bucket.from, to: bucket.to });
  }
  return bucketLabel(bucket, size);
}

const AIM_LABELS = 12;

/** One currency's chart: bars per the mode, and the readout and table (rule 15, as `yearChart`). */
export function trendChart(
  block: TrendBlock,
  mode: TrendMode,
  size: TrendSize,
  format: ChartFormat,
): TrendChart {
  const { bars, extra } = trendLines(mode);
  const shown = [...bars, ...extra];
  const title = `${MODE_LABELS[mode]} (${block.currency})`;
  const linesOf = (totals: ReportTotals) =>
    shown.map((line) => ({
      label: LINE_TITLES[line.line],
      value: format.amountText(totals[line.field]),
    }));
  return {
    currency: block.currency,
    title,
    axis: {
      labels: block.points.map((point) => bucketLabel(point.bucket, size)),
      ticks: format.shortText,
      names: block.points.map(
        (point) =>
          `${bucketName(point.bucket, size)}: ${linesOf(point.totals)
            .map((line) => `${line.label} ${line.value}`)
            .join(', ')}`,
      ),
      labelStep: Math.max(1, Math.ceil(block.points.length / AIM_LABELS)),
    },
    series: bars.map((line) => ({
      key: line.line,
      label: LINE_TITLES[line.line],
      points: block.points.map((point) => barOf(point.totals[line.field])),
    })),
    readout(index) {
      const point = block.points[index ?? block.points.length - 1];
      if (point === undefined) return null;
      return { title: bucketName(point.bucket, size), lines: linesOf(point.totals) };
    },
    table: {
      columns: [PERIOD_TEXT, ...shown.map((line) => LINE_TITLES[line.line])],
      rows: block.points.map((point) => ({
        key: point.bucket.from,
        cells: [
          bucketName(point.bucket, size),
          ...shown.map((line) => format.amountText(point.totals[line.field])),
        ],
      })),
    },
  };
}

/** Any bar's amount of any currency is too large to draw. */
export const trendTooLarge = (blocks: readonly TrendBlock[], mode: TrendMode): boolean => {
  const { bars, extra } = trendLines(mode);
  return anyTooLarge(
    blocks.flatMap((block) =>
      block.points.flatMap((point) => [...bars, ...extra].map((line) => point.totals[line.field])),
    ),
  );
};
