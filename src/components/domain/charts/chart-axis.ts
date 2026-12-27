import { linearScale, niceTicks } from './chart-geometry';
import type { ChartAxis, ChartSeries } from './chart-types';

/** A dashed horizontal line at `value`, named by `label` (a budget limit, for example). */
export interface ChartReference {
  label: string;
  value: number;
}

/** The drawing width before the container is measured (and where it cannot be). */
export const CHART_WIDTH = 480;
/** The least left gutter, in viewBox units (the y tick labels sit in it). */
const LEFT = 56;
/** A safe width per character of a 10 px tick label, the gap to the plot and the edge margin. */
const TICK_CHAR = 6;
const TICK_GAP = 6;
const EDGE = 4;
/** The least right margin. */
const RIGHT = 12;
const TOP = 14;
const BOTTOM = 24;
/** The least room a bottom label gets, in viewBox units, before labels are thinned out. */
const LABEL_ROOM = 36;

export interface PlotLayout {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  ticks: readonly number[];
  y: (value: number) => number;
  /** The centre of the column of x index `index`. */
  x: (index: number) => number;
  /** The width of one column. */
  band: number;
  /** Every how-many-th x label is drawn. */
  labelEvery: number;
}

/**
 * The shared plot of a line or bar chart. The y range always holds zero and the reference value, so
 * negative values get a zero line and bars can go down from it.
 */
export function plotLayout(
  axis: ChartAxis,
  series: readonly ChartSeries[],
  reference: ChartReference | undefined,
  height: number,
  width: number = CHART_WIDTH,
): PlotLayout {
  const values = [0, ...(reference ? [reference.value] : [])];
  for (const line of series)
    for (const point of line.points) if (point !== null) values.push(point);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const low = ticks[0] ?? 0;
  const high = ticks[ticks.length - 1] ?? 1;
  // The gutter fits the widest tick label (such as "$500.00 CAD"), so none is cut at the left edge.
  const longest = Math.max(0, ...ticks.map((tick) => axis.ticks(tick).length));
  const left = Math.max(LEFT, longest * TICK_CHAR + TICK_GAP + EDGE);
  // The right margin fits half of the longest x label (such as "Dec 30"), centred on its column.
  const longestLabel = Math.max(0, ...axis.labels.map((label) => label.length));
  const right = Math.max(RIGHT, (longestLabel * TICK_CHAR) / 2);
  const columns = Math.max(axis.labels.length, 1);
  const band = Math.max(width - left - right, 1) / columns;
  return {
    width,
    height,
    left,
    right,
    top: TOP,
    bottom: BOTTOM,
    ticks,
    y: linearScale([low, high], [height - BOTTOM, TOP]),
    x: (index) => left + band * (index + 0.5),
    band,
    labelEvery: Math.max(1, Math.ceil(LABEL_ROOM / band)),
  };
}

/** The x indexes that have a value in at least one series: the ones a keyboard can reach. */
export function drawnIndexes(axis: ChartAxis, series: readonly ChartSeries[]): number[] {
  return axis.labels.flatMap((_, index) =>
    series.some((line) => line.points[index] != null) ? [index] : [],
  );
}

/** The accessible name of one column: its x label and each series' value there (gaps are left out). */
export function columnLabel(
  axis: ChartAxis,
  series: readonly ChartSeries[],
  index: number,
): string {
  const named = axis.names?.[index];
  if (named !== undefined) return named;
  const parts = series.flatMap((line) => {
    const value = line.points[index];
    return value == null ? [] : [`${line.label} ${axis.ticks(value)}`];
  });
  return `${axis.labels[index] ?? ''}: ${parts.join(', ')}`;
}

/** Whether the x label at `index` is drawn: every `labelEvery`-th, or with a `labelStep` the 5th, 10th, ... widened in whole steps. */
export function showsLabel(index: number, labelEvery: number, labelStep?: number): boolean {
  if (labelStep === undefined) return index % labelEvery === 0;
  return (index + 1) % (labelStep * Math.ceil(labelEvery / labelStep)) === 0;
}
