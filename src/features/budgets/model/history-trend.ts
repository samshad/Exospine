import {
  type Budget,
  colourPicker,
  type HistoryChart,
  isTooLarge,
  isWarningTone,
  monthDay,
  type PeriodRow,
  type TotalAmount,
} from '@/domain';

import { periodRange, spentLabel } from './budget-detail-data';
import { PERIOD_COLUMN, TREND_LIMIT_LABEL, TREND_TITLE } from './history-text';
import type { ReadoutText } from './trajectory-text';
import type { WatchedLine } from './watch-categories';

/** Dashes that tell the watched lines apart from each other and from the solid total; each takes its Category colour (§10 item 4). */
const WATCHED_DASHES = ['2 3', '8 3', '8 3 2 3', '1 4'] as const;

/** The id of a History card, so a chart point can scroll to it. */
export const historyCardId = (key: string): string => `history-card-${key}`;

interface TrendSeries {
  readonly key: string;
  readonly label: string;
  readonly colour: string;
  readonly dash?: string;
  readonly points: readonly (number | null)[];
  readonly pointColours: readonly (string | undefined)[];
}

/** The Period trend chart as numbers and text: periods oldest to newest (stories 101, 108; plan §5 FC5). */
export interface PeriodTrendModel {
  readonly title: string;
  readonly axis: {
    readonly labels: readonly string[];
    readonly ticks: (value: number) => string;
    readonly names: readonly string[];
  };
  /** The total, then one line per watched Category. */
  readonly series: readonly TrendSeries[];
  /** The legend shows only while a Category is watched (plan §5 FC5). */
  readonly legend: boolean;
  readonly reference: { readonly label: string; readonly value: number } | undefined;
  /** The History card key of each x index. */
  readonly keys: readonly string[];
  readonly table: {
    readonly columns: readonly string[];
    readonly rows: readonly { key: string; cells: readonly string[] }[];
  };
}

interface TrendInput {
  readonly budget: Budget;
  /** Newest first, as `periodRows` gives them. */
  readonly rows: readonly PeriodRow[];
  /** The watched Categories, each with its own rows over the same periods. */
  readonly watched: readonly WatchedLine[];
  readonly amountText: (amount: TotalAmount) => string;
  readonly shortText: (minor: number) => string;
}

const numberOf = (amount: TotalAmount): number | null => (isTooLarge(amount) ? null : amount);

export function periodTrend({
  budget,
  rows,
  watched,
  amountText,
  shortText,
}: TrendInput): PeriodTrendModel {
  const ordered = [...rows].reverse();
  const label = spentLabel(budget.side);
  const limit = numberOf(budget.amount);
  const colours = ordered.map((row) =>
    isWarningTone(budget.side, row.progress.status === 'over') ? 'var(--destructive)' : undefined,
  );
  const pick = colourPicker();
  const lines = watched.map((line) => ({
    name: line.category.name,
    colour: pick(line.category.colour),
    rows: [...line.rows].reverse(),
  }));
  return {
    title: TREND_TITLE,
    axis: {
      labels: ordered.map((row) => monthDay(row.period.from)),
      ticks: shortText,
      names: ordered.map((row, at) =>
        [
          `${periodRange(row.period)}, ${amountText(row.total)}`,
          ...lines.flatMap((line) => {
            const value = line.rows[at];
            return value === undefined ? [] : [`${line.name} ${amountText(value.total)}`];
          }),
        ].join(', '),
      ),
    },
    series: [
      {
        key: 'total',
        label,
        colour: 'var(--primary)',
        points: ordered.map((row) => numberOf(row.total)),
        pointColours: colours,
      },
      ...watched.map((line, at) => ({
        key: `watched-${line.category.id}`,
        label: line.category.name,
        colour: lines[at]?.colour ?? 'currentColor',
        dash: WATCHED_DASHES[at % WATCHED_DASHES.length] ?? WATCHED_DASHES[0],
        points: (lines[at]?.rows ?? []).map((row) => numberOf(row.total)),
        pointColours: [],
      })),
    ],
    legend: watched.length > 0,
    reference: limit === null ? undefined : { label: TREND_LIMIT_LABEL, value: limit },
    keys: ordered.map((row) => String(row.period.index)),
    table: {
      columns: [PERIOD_COLUMN, label, ...watched.map((line) => line.category.name)],
      rows: ordered.map((row, index) => ({
        key: String(row.period.index),
        cells: [
          periodRange(row.period),
          amountText(row.total),
          ...lines.map((line) => {
            const value = line.rows[index];
            return value === undefined ? '' : amountText(value.total);
          }),
        ],
      })),
    },
  };
}

/** The readout of period `index`: its range and each series' amount (from the table's cells); null index shows the current (newest) period. */
export function trendReadout(trend: PeriodTrendModel, index: number | null): ReadoutText | null {
  const row = trend.table.rows[index ?? trend.table.rows.length - 1];
  const [title, ...amounts] = row?.cells ?? [];
  if (title === undefined) return null;
  return {
    title,
    lines: amounts.map((value, at) => ({ label: trend.table.columns[at + 1] ?? '', value })),
  };
}

export interface PeriodTrendData {
  readonly trend: PeriodTrendModel;
  readonly chart: HistoryChart;
  readonly onChart: (chart: HistoryChart) => void;
  /** The card key highlighted: the chart point in use, if any. */
  readonly activeKey: string | null;
  /** A point index (hover, focus, tap) or null. */
  readonly onActive: (index: number | null) => void;
  /** Focus, click or Enter/Space on a point: scroll its card into view. */
  readonly onChoose: () => void;
  /** The sticky card's height in px, for the cards' scroll margin. */
  readonly stickyHeight: number;
  readonly setStickyBox: (node: HTMLElement | null) => void;
}
