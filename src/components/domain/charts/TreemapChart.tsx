import { sharePercentText } from '@/shared/lib/share-texts';

import type { ShareChartProps } from './chart-types';
import { SharePart, ShareGroup } from './share-chart';
import { partStroke, useBoxWidth, useShareParts } from './use-share-parts';
import { treemapRects } from './treemap';

const HEIGHT = 200;
const DEFAULT_WIDTH = 320;
/** Rough width of one character at the label size, and the room a label needs around it. */
const CHAR_WIDTH = 6.5;
const PAD = 6;
const NAME_AND_PERCENT_HEIGHT = 34;

/**
 * A squarified treemap of the slices with a positive value, 200 px high and as wide as its
 * container. A box shows its name and percent only when they fit; every part is a focusable button
 * as on the donut. Pair it with a `ChartTable`.
 */
export function TreemapChart(props: ShareChartProps) {
  const [ref, width] = useBoxWidth(DEFAULT_WIDTH);
  const parts = useShareParts(props);
  const rects = treemapRects(
    parts.drawn.map((part) => part.slice.value),
    width,
    HEIGHT,
  );
  return (
    <div ref={ref} className="w-full">
      <ShareGroup
        name={props.name}
        onActive={props.onActive}
        viewBox={`0 0 ${String(width)} ${String(HEIGHT)}`}
        className="block h-auto w-full"
      >
        {parts.drawn.map((part, at) => {
          const rect = rects[at];
          if (rect === undefined) return null;
          const percent = sharePercentText(parts.percents[at] ?? 0, part.slice.value > 0);
          const shown = part.slice.name ?? part.slice.label;
          const longest = Math.max(shown.length, percent.length);
          const fits =
            rect.height >= NAME_AND_PERCENT_HEIGHT && rect.width >= longest * CHAR_WIDTH + PAD * 2;
          return (
            <SharePart key={part.slice.key} parts={parts} part={part}>
              <rect
                x={rect.x}
                y={rect.y}
                width={rect.width}
                height={rect.height}
                fill={part.slice.colour}
                {...partStroke(part.index === parts.activeIndex)}
              />
              {fits && (
                <text
                  x={rect.x + PAD}
                  y={rect.y + 16}
                  fontSize="11"
                  fill="var(--background)"
                  pointerEvents="none"
                >
                  <tspan>{shown}</tspan>
                  <tspan x={rect.x + PAD} dy="14">
                    {percent}
                  </tspan>
                </text>
              )}
            </SharePart>
          );
        })}
      </ShareGroup>
    </div>
  );
}
