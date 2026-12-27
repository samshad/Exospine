import {
  type BudgetPeriod,
  type CategoryKind,
  type TrajectoryMode,
  type TrajectoryRange,
  type TrajectorySeries,
} from '@/domain';

import { DAILY_TEXT, DAY_COLUMN_TEXT } from '@/shared/lib/common-texts';
import { type LoadState } from '@/shared/lib/load-status';

import { periodRange } from './budget-detail-data';

/** The Spending / Earning trajectory card texts (plan M3.2c §6, §10 items 3, 5, 9; story 100), built once here. */
export const TRAJECTORY_TITLE: Record<CategoryKind, string> = {
  expense: 'Spending trajectory',
  income: 'Earning trajectory',
};
export const VALUES_LABEL = 'Trajectory values';
export const RANGE_LABEL = 'Trajectory range';
export const PRIOR_PERIODS_TEXT = 'Prior periods';

export const MODE_OPTIONS: readonly { value: TrajectoryMode; label: string }[] = [
  { value: 'cumulative', label: 'Cumulative' },
  { value: 'daily', label: DAILY_TEXT },
];
export const RANGE_OPTIONS: readonly { value: TrajectoryRange; label: string }[] = [
  { value: 'to-today', label: 'To today' },
  { value: 'full', label: 'Full period' },
];

/** "Day 12": an x label, so a point's name starts with its day number. */
export const dayLabel = (day: number): string => `${DAY_COLUMN_TEXT} ${String(day)}`;

/**
 * Each point's accessible name, "Day <n>, <amount>" with the current line's exact amount (plan §5).
 * The names stop at the current line's first gap (days to come), so a point drawn only by a prior
 * line keeps the chart's default name: its day and each line's value.
 */
export function trajectoryNames(
  axis: readonly number[],
  current: readonly (number | null)[],
  amountText: (value: number) => string,
): string[] {
  const names: string[] = [];
  for (const [at, day] of axis.entries()) {
    const value = current[at];
    if (value == null) break;
    names.push(`${dayLabel(day)}, ${amountText(value)}`);
  }
  return names;
}

/** Chart height in CSS pixels, fixed (plan §5 FC3). */
export const TRAJECTORY_CHART_HEIGHT = 180;
/** A row of the key: 16 px and the 4 px above it. */
const LEGEND_ROW = 20;
/** Key rows held on a phone: the Budget limit and the current line; a repeating Budget also has two prior lines. */
const LEGEND_ROWS = 2;
const PRIOR_LEGEND_ROWS = 4;

/** The chart block's height: the chart plus its legend, with room for Prior periods always held (§10 item 13). */
export const trajectoryBlockHeight = (repeating: boolean): number =>
  TRAJECTORY_CHART_HEIGHT + LEGEND_ROW * (repeating ? PRIOR_LEGEND_ROWS : LEGEND_ROWS);

/** The prior periods that exist, nearest first: up to two before the shown one (§5 FC3). */
export function priorPeriodsOf(
  period: BudgetPeriod,
  periodAt: (k: number) => BudgetPeriod | null,
): BudgetPeriod[] {
  return [1, 2].flatMap((back) => {
    const found = periodAt(period.index - back);
    return found === null ? [] : [found];
  });
}

const PRIOR_DASHES = ['6 4', '2 3'] as const;

/** The lines, current first, each labelled with its range; prior lines are dashed. */
export function trajectoryLines(
  period: BudgetPeriod,
  series: TrajectorySeries,
  showPrior: boolean,
): TrajectoryLine[] {
  const lines: TrajectoryLine[] = [
    {
      key: 'current',
      label: periodRange(period),
      colour: 'var(--primary)',
      points: series.current,
    },
  ];
  if (!showPrior) return lines;
  series.prior.forEach((line, at) => {
    lines.push({
      key: `prior-${String(at + 1)}`,
      label: periodRange({ index: period.index - at - 1, from: line.from, to: line.to }),
      colour: 'var(--muted-foreground)',
      dash: PRIOR_DASHES[at] ?? '6 4',
      points: line.points,
    });
  });
  return lines;
}

/** The table version: a "Day" column, then one column per line (story 108). */
export function trajectoryTable(
  axis: readonly number[],
  lines: readonly TrajectoryLine[],
  amountText: (value: number) => string,
): { columns: string[]; rows: TrajectoryTableRow[] } {
  return {
    columns: [DAY_COLUMN_TEXT, ...lines.map((line) => line.label)],
    rows: axis.map((day, at) => ({
      key: String(day),
      cells: [
        String(day),
        ...lines.map((line) => {
          const value = line.points[at];
          return value == null ? '' : amountText(value);
        }),
      ],
    })),
  };
}

/** A chart's readout text: a title and one label and value per figure (the shape `ChartReadout` takes). */
export interface ReadoutText {
  readonly title: string;
  readonly lines: readonly { readonly label: string; readonly value: string }[];
}

/**
 * The readout of day `index`: "Day n" and each line's value there (a line with no point that day is
 * left out). With nothing highlighted it shows today: the current line's last point.
 */
export function trajectoryReadout(
  card: Pick<TrajectoryCardModel, 'axisLabels' | 'lines' | 'table'>,
  index: number | null,
): ReadoutText | null {
  const current = card.lines[0]?.points ?? [];
  const at = index ?? current.findLastIndex((point) => point != null);
  const title = card.axisLabels[at];
  const cells = card.table.rows[at]?.cells;
  if (at < 0 || title === undefined || cells === undefined) return null;
  return {
    title,
    // The table cells already hold each line's amount text; an empty cell is a day with no point.
    lines: card.lines.flatMap((line, i) => {
      const value = cells[i + 1];
      return value === undefined || value === '' ? [] : [{ label: line.label, value }];
    }),
  };
}

/** One line of the chart (the shape `LineChart` takes). */
export interface TrajectoryLine {
  readonly key: string;
  readonly label: string;
  readonly colour: string;
  readonly dash?: string;
  readonly points: readonly (number | null)[];
}

export interface TrajectoryTableRow {
  readonly key: string;
  readonly cells: readonly string[];
}

export interface TrajectoryCardModel {
  readonly title: string;
  readonly tooLarge: boolean;
  readonly axisLabels: readonly string[];
  readonly axisNames: readonly string[];
  readonly lines: readonly TrajectoryLine[];
  readonly reference: { readonly label: string; readonly value: number } | undefined;
  readonly ticks: (value: number) => string;
  readonly table: {
    readonly columns: readonly string[];
    readonly rows: readonly TrajectoryTableRow[];
  };
  /** Prior periods can be shown (a repeating Budget). */
  readonly repeating: boolean;
  readonly mode: TrajectoryMode;
  /** What is drawn: an ongoing Budget is always To today whatever was saved. */
  readonly range: TrajectoryRange;
  readonly rangeLocked: boolean;
  readonly prior: boolean;
}

export interface TrajectoryData extends LoadState {
  /** Null until the day totals are in. */
  readonly card: TrajectoryCardModel | null;
  readonly activeIndex: number | null;
  readonly onActive: (index: number | null) => void;
  readonly onMode: (mode: TrajectoryMode) => void;
  readonly onRange: (range: TrajectoryRange) => void;
  readonly onPrior: () => void;
}
