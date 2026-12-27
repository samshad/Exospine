import { useState } from 'react';

import { sharePercents } from '@/domain';
import { useElementWidth } from '@/shared/hooks/use-element-width';

import type { ChartSlice, ShareChartProps } from './chart-types';
import { type ChartPointProps, useChartPoints } from './roving-points';

export interface DrawnPart {
  slice: ChartSlice;
  /** The slice's index in `slices` (what `onActive` gets). */
  index: number;
  /** The summed value of the drawn parts before this one. */
  before: number;
}

export interface ShareParts {
  /** The slices with a positive value, in order. */
  drawn: readonly DrawnPart[];
  total: number;
  /** Whole percents, one per drawn part: the slice's own `percent` when set, else its share of the drawn total (summing to 100). */
  percents: readonly number[];
  activeIndex: number;
  point: (index: number, label: string) => ChartPointProps;
}

/**
 * What every share chart (donut, strip, boxes, bars) shares: one point per slice with a positive
 * value, through `useChartPoints` (arrows move, Enter or Space selects, Escape clears).
 */
export function useShareParts({
  slices,
  activeKey,
  onActive,
  select,
}: Pick<ShareChartProps, 'slices' | 'activeKey' | 'onActive' | 'select'>): ShareParts {
  const positive = slices.flatMap((slice, index) => (slice.value > 0 ? [{ slice, index }] : []));
  const drawn = positive.map((part, at) => ({
    ...part,
    before: positive.slice(0, at).reduce((sum, p) => sum + p.slice.value, 0),
  }));
  const total = positive.reduce((sum, part) => sum + part.slice.value, 0);
  const indexOf = (key: string | null) => {
    const at = slices.findIndex((slice) => slice.key === key);
    return at < 0 ? null : at;
  };
  const active = indexOf(activeKey);
  const activeIndex = active ?? -1;
  const point = useChartPoints(
    drawn.map((part) => part.index),
    active,
    onActive,
    select && { index: indexOf(select.key), onSelect: select.onSelect },
  );
  const shared = sharePercents(drawn.map((part) => BigInt(Math.round(part.slice.value))));
  const percents = drawn.map((part, at) => part.slice.percent ?? shared[at] ?? 0);
  return { drawn, total, percents, activeIndex, point };
}

/** A ref callback for the chart's wrapper and its measured width in whole CSS pixels (`fallback` until measured). */
export function useBoxWidth(fallback: number): [(node: HTMLDivElement | null) => void, number] {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const measured = useElementWidth(box);
  return [setBox, measured ? Math.round(measured) : fallback];
}

/** The stroke of a part: the foreground when active, else the background gap between parts. */
export function partStroke(active: boolean) {
  return {
    stroke: active ? 'var(--foreground)' : 'var(--background)',
    strokeWidth: active ? 1.5 : 0.75,
  };
}
