import { type ReactNode, useState } from 'react';

import { useElementWidth } from '@/shared/hooks/use-element-width';

import {
  columnLabel,
  drawnIndexes,
  plotLayout,
  showsLabel,
  type ChartReference,
  type PlotLayout,
} from './chart-axis';
import type { ChartAxis, ChartSeries } from './chart-types';
import { useChartPoints, useClearOnLeave } from './roving-points';

export interface ChartFrameProps {
  axis: ChartAxis;
  series: readonly ChartSeries[];
  reference?: ChartReference | undefined;
  /** The highlighted x index; null for none. */
  activeIndex: number | null;
  /** Hover, focus, tap, Enter and Space call this with the x index; Escape and the mouse or focus leaving with null. */
  onActive: (index: number | null) => void;
  /** The chart's accessible name. */
  name: string;
  /** The height in CSS pixels; the width fills the container (measured, so text keeps its size). */
  height: number;
  /** Name the series in the key (default true); a chart with one series may leave them out. */
  legend?: boolean;
}

interface FrameProps extends ChartFrameProps {
  /** Drawn behind the focusable columns (the lines of a line chart). */
  under?: (layout: PlotLayout) => ReactNode;
  /** Drawn inside the focusable column of x index `index` (dots or bars). */
  column: (layout: PlotLayout, index: number, active: boolean) => ReactNode;
}

/** The reference line, in the plot and in the key. */
const REFERENCE_LINE = { colour: 'var(--destructive)', dash: '5 4' };

function KeyItem({ line, label }: { line: Pick<ChartSeries, 'colour' | 'dash'>; label: string }) {
  return (
    <li className="flex max-w-full items-center gap-1.5 wrap-anywhere">
      <Swatch line={line} />
      {label}
    </li>
  );
}

function Swatch({ line }: { line: Pick<ChartSeries, 'colour' | 'dash'> }) {
  return (
    <svg width="24" height="8" aria-hidden="true" className="shrink-0">
      <line
        x1="0"
        x2="24"
        y1="4"
        y2="4"
        stroke={line.colour}
        strokeWidth="2"
        strokeDasharray={line.dash}
      />
    </svg>
  );
}

/**
 * What line and bar charts share: the axes, zero line, dashed reference line, one focusable column
 * per x index (roving tabindex: arrows move, Enter or Space selects, Escape clears) and a key that
 * names the reference line first, then tells series apart by dash and label as well as colour. Pair it with a `ChartTable`.
 */
export function ChartFrame({
  axis,
  series,
  reference,
  activeIndex,
  onActive,
  name,
  height,
  legend = true,
  under,
  column,
}: FrameProps) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const measured = useElementWidth(box);
  const layout = plotLayout(
    axis,
    series,
    reference,
    height,
    measured ? Math.round(measured) : undefined,
  );
  const indexes = drawnIndexes(axis, series);
  const point = useChartPoints(indexes, activeIndex, onActive);
  const clear = useClearOnLeave(onActive);
  const plotRight = layout.width - layout.right;
  const zero = layout.y(0);

  return (
    <div ref={setBox} className="w-full">
      <svg
        role="group"
        aria-label={name}
        viewBox={`0 0 ${String(layout.width)} ${String(layout.height)}`}
        className="block h-auto w-full"
        {...clear}
      >
        {layout.ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={layout.left}
              x2={plotRight}
              y1={layout.y(tick)}
              y2={layout.y(tick)}
              stroke="var(--border)"
              strokeWidth="0.5"
            />
            <text
              x={layout.left - 6}
              y={layout.y(tick)}
              textAnchor="end"
              dominantBaseline="central"
              fontSize="10"
              fill="var(--muted-foreground)"
            >
              {axis.ticks(tick)}
            </text>
          </g>
        ))}
        <line
          data-testid="zero-line"
          x1={layout.left}
          x2={plotRight}
          y1={zero}
          y2={zero}
          stroke="var(--foreground)"
          strokeWidth="1"
        />
        {axis.labels.map((label, index) =>
          showsLabel(index, layout.labelEvery, axis.labelStep) ? (
            <text
              key={index}
              x={layout.x(index)}
              y={layout.height - layout.bottom + 14}
              textAnchor="middle"
              fontSize="10"
              fill="var(--muted-foreground)"
            >
              {label}
            </text>
          ) : null,
        )}
        {under?.(layout)}
        {indexes.map((index) => {
          const active = index === activeIndex;
          return (
            <g
              key={index}
              {...point(index, columnLabel(axis, series, index))}
              className="cursor-pointer outline-none [&:focus-visible>.hit]:stroke-foreground"
            >
              <rect
                className="hit"
                x={layout.x(index) - layout.band / 2}
                y={layout.top}
                width={layout.band}
                height={layout.height - layout.top - layout.bottom}
                fill={active ? 'var(--muted)' : 'transparent'}
                fillOpacity={active ? 0.6 : 1}
                stroke="transparent"
                strokeWidth="1.5"
              />
              {column(layout, index, active)}
            </g>
          );
        })}
        {reference && (
          <g data-testid="reference-line">
            <line
              x1={layout.left}
              x2={plotRight}
              y1={layout.y(reference.value)}
              y2={layout.y(reference.value)}
              stroke={REFERENCE_LINE.colour}
              strokeWidth="1.5"
              strokeDasharray={REFERENCE_LINE.dash}
              pointerEvents="none"
            />
          </g>
        )}
      </svg>
      {(legend || reference) && (
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {reference && <KeyItem line={REFERENCE_LINE} label={reference.label} />}
          {legend &&
            series.map((line) => <KeyItem key={line.key} line={line} label={line.label} />)}
        </ul>
      )}
    </div>
  );
}
