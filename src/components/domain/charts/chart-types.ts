import type { ReactNode } from 'react';

/** One slice of a donut: `colour` is any CSS colour; a value at or below zero draws no arc. */
export interface ChartSlice {
  key: string;
  /** The part's accessible name (it may carry the amount and share). */
  label: string;
  /** The short name drawn on the part (`TreemapChart`, `ShareBars`); else the label. */
  name?: string;
  value: number;
  colour: string;
  /** The money of this slice as shown text; `ShareBars` shows it in place of the percent when set. */
  amountText?: string;
  /** The slice's whole percent from the screen's own ranking, so a chart shows the same percent as the rows; else the chart shares out the drawn parts. */
  percent?: number;
}

/** One line or one set of bars. A null point is a gap. Series differ by `dash` and label, not colour alone. */
export interface ChartSeries {
  key: string;
  label: string;
  colour: string;
  /** An SVG `stroke-dasharray`, such as "4 3"; omitted for a solid line. */
  dash?: string;
  points: readonly (number | null)[];
  /** A bar's own colour per x index (bar charts only); a missing entry keeps `colour`. */
  pointColours?: readonly (string | undefined)[];
}

/** The x labels of a line or bar chart and the formatter of its y ticks. */
export interface ChartAxis {
  labels: readonly string[];
  ticks: (value: number) => string;
  /** A whole accessible name per x index, used instead of the label and values; a missing entry keeps them. */
  names?: readonly string[];
  /** Label only every this-many-th index (the 5th, 10th, ...), widened in whole steps on a narrow chart. */
  labelStep?: number;
}

/** The colour of the grey "Other" part that groups small Categories. */
export const OTHER_SLICE_COLOUR = 'var(--muted-foreground)';

/** Income uses the primary colour, Spending the muted one; red stays for over-limit on Budgets (D5). */
export const INCOME_COLOUR = 'var(--primary)';
export const SPENDING_COLOUR = 'var(--muted-foreground)';

/** The props of every share chart (donut, strip, boxes, bars). */
export interface ShareChartProps {
  slices: readonly ChartSlice[];
  /** The key of the highlighted slice; null for none. */
  activeKey: string | null;
  /** Hover, focus, tap, Enter and Space call this with the slice's index; Escape with null. */
  onActive: (index: number | null) => void;
  /**
   * A chart whose tap opens something: only tap, click, Enter and Space call `onSelect` with the index,
   * and Escape with null; hover and focus then only call `onActive`. `aria-pressed` follows the open
   * part (`key`), not the highlight, so a screen reader hears "pressed" only on what is open.
   */
  select?: { key: string | null; onSelect: (index: number | null) => void };
  /** The chart's accessible name. */
  name: string;
}

/** What a `ChartReadout` shows: a title and one label and value per series or figure. */
export interface ChartReadoutValue {
  title: string;
  lines: readonly { label: string; value: string }[];
}

/** One row of a `ChartTable`: the first cell is the row header. */
export interface ChartTableRow {
  key: string;
  cells: readonly ReactNode[];
}
