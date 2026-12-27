import { sharePercentText } from '@/shared/lib/share-texts';

import type { ShareChartProps } from './chart-types';
import { SharePart, ShareGroup } from './share-chart';
import { partStroke, useBoxWidth, useShareParts } from './use-share-parts';

const DEFAULT_WIDTH = 320;
const ROW = 36;
const BAR_HEIGHT = 8;
const CHAR_WIDTH = 6.5;
/** Gap kept between the name and the figure at the right. */
const GAP = 12;

/** The name cut to `max` characters with an ellipsis. */
function fitted(name: string, max: number): string {
  return name.length <= max ? name : `${name.slice(0, Math.max(max - 1, 1))}…`;
}

/**
 * One row per slice with a positive value: the name above, its amount (`amountText`, else its
 * percent) at the right and a bar of its share below, so names stay readable on a phone. Each row
 * is a focusable button as on the donut. Pair it with a `ChartTable`.
 */
export function ShareBars(props: ShareChartProps) {
  const [ref, width] = useBoxWidth(DEFAULT_WIDTH);
  const parts = useShareParts(props);
  const largest = Math.max(...parts.drawn.map((part) => part.slice.value), 1);
  const figures = parts.drawn.map(
    (part, at) =>
      part.slice.amountText ?? sharePercentText(parts.percents[at] ?? 0, part.slice.value > 0),
  );
  const figureRoom = Math.max(...figures.map((text) => text.length), 4) * CHAR_WIDTH + GAP;
  const maxChars = Math.floor((width - figureRoom) / CHAR_WIDTH);
  return (
    <div ref={ref} className="w-full">
      <ShareGroup
        name={props.name}
        onActive={props.onActive}
        viewBox={`0 0 ${String(width)} ${String(parts.drawn.length * ROW)}`}
        className="block h-auto w-full"
      >
        {parts.drawn.map((part, at) => {
          const top = at * ROW;
          return (
            <SharePart key={part.slice.key} parts={parts} part={part}>
              <rect
                x={0}
                y={top + 18}
                width={Math.max((part.slice.value / largest) * width, 2)}
                height={BAR_HEIGHT}
                rx={2}
                fill={part.slice.colour}
                {...partStroke(part.index === parts.activeIndex)}
              />
              <text x={0} y={top + 12} fontSize="12" fill="var(--foreground)">
                {fitted(part.slice.name ?? part.slice.label, maxChars)}
              </text>
              <text
                x={width}
                y={top + 12}
                fontSize="12"
                textAnchor="end"
                fill="var(--muted-foreground)"
              >
                {figures[at]}
              </text>
              <rect x={0} y={top} width={width} height={ROW} fill="transparent" />
            </SharePart>
          );
        })}
      </ShareGroup>
    </div>
  );
}
