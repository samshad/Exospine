import { ChartFrame, type ChartFrameProps } from './ChartFrame';

/** Share of a column the bars fill; the rest is the gap between columns. */
const FILL = 0.8;

/**
 * Bars over x labels: the series sit side by side in each column, and a negative value goes down
 * from the zero line. A null point has no bar. Each x index is a focusable column (see `ChartFrame`).
 */
export function BarChart(props: ChartFrameProps) {
  const { series } = props;
  return (
    <ChartFrame
      {...props}
      column={(layout, index, active) => {
        const slot = (layout.band * FILL) / Math.max(series.length, 1);
        const start = layout.x(index) - (layout.band * FILL) / 2;
        const zero = layout.y(0);
        return series.map((line, at) => {
          const value = line.points[index];
          if (value == null) return null;
          const top = layout.y(value);
          return (
            <rect
              key={line.key}
              x={start + slot * at}
              y={Math.min(top, zero)}
              width={slot}
              height={Math.abs(top - zero)}
              fill={line.pointColours?.[index] ?? line.colour}
              stroke={active ? 'var(--foreground)' : 'none'}
              strokeWidth="1"
            />
          );
        });
      }}
    />
  );
}
