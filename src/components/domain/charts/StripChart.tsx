import type { ShareChartProps } from './chart-types';
import { SharePart, ShareGroup } from './share-chart';
import { partStroke, useShareParts } from './use-share-parts';

const HEIGHT = 24;

/**
 * One horizontal bar of the slices with a positive value, left to right in slice order, each as
 * wide as its share. Each part is a focusable button as on the donut. Pair it with a `ChartTable`.
 */
export function StripChart(props: ShareChartProps) {
  const parts = useShareParts(props);
  return (
    <ShareGroup
      name={props.name}
      onActive={props.onActive}
      viewBox={`0 0 100 ${String(HEIGHT)}`}
      className="block w-full"
      preserveAspectRatio="none"
      height={HEIGHT}
    >
      {parts.drawn.map((part) => (
        <SharePart key={part.slice.key} parts={parts} part={part}>
          <rect
            x={(part.before / parts.total) * 100}
            y={0}
            width={(part.slice.value / parts.total) * 100}
            height={HEIGHT}
            fill={part.slice.colour}
            vectorEffect="non-scaling-stroke"
            {...partStroke(part.index === parts.activeIndex)}
          />
        </SharePart>
      ))}
    </ShareGroup>
  );
}
