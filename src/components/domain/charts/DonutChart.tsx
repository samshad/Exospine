import type { ReactNode } from 'react';

import { arcPath } from './chart-geometry';
import type { ShareChartProps } from './chart-types';
import { SharePart, ShareGroup } from './share-chart';
import { partStroke, useShareParts } from './use-share-parts';

type DonutChartProps = ShareChartProps & {
  /** Drawn in the hole: a label and a total, for example. */
  centre?: ReactNode;
};

const SIZE = 100;
const CENTRE = SIZE / 2;
const OUTER = 48;
const INNER = 30;

/**
 * A donut of the slices with a positive value. Each arc is a focusable button (roving tabindex:
 * arrows move, Enter or Space selects, Escape clears), so it works by keyboard and touch as well
 * as hover. Pair it with a `ChartTable`.
 */
export function DonutChart({ centre, ...props }: DonutChartProps) {
  const parts = useShareParts(props);

  return (
    <div className="relative mx-auto aspect-square w-full max-w-64">
      <ShareGroup
        name={props.name}
        onActive={props.onActive}
        viewBox="0 0 100 100"
        className="size-full"
      >
        {parts.drawn.map((part) => {
          const start = (part.before / parts.total) * Math.PI * 2;
          const end = start + (part.slice.value / parts.total) * Math.PI * 2;
          return (
            <SharePart key={part.slice.key} parts={parts} part={part}>
              <path
                d={arcPath(CENTRE, CENTRE, OUTER, INNER, start, end)}
                fill={part.slice.colour}
                fillRule="evenodd"
                {...partStroke(part.index === parts.activeIndex)}
              />
            </SharePart>
          );
        })}
      </ShareGroup>
      {centre !== undefined && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-center">
          <div className="max-w-[55%]">{centre}</div>
        </div>
      )}
    </div>
  );
}
