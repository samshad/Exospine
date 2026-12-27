import { polyline } from './chart-geometry';
import { ChartFrame, type ChartFrameProps } from './ChartFrame';

/**
 * Lines over x labels. A null point breaks its line. Each x index is a focusable column (see
 * `ChartFrame`); series differ by dash and legend label as well as colour.
 */
export function LineChart(props: ChartFrameProps) {
  const { series } = props;
  return (
    <ChartFrame
      {...props}
      under={(layout) =>
        series.map((line) => (
          <path
            key={line.key}
            d={polyline(line.points, layout.x, layout.y)}
            fill="none"
            stroke={line.colour}
            strokeWidth="2"
            strokeDasharray={line.dash}
            strokeLinejoin="round"
            strokeLinecap="round"
            pointerEvents="none"
          />
        ))
      }
      column={(layout, index, active) =>
        series.map((line) => {
          const value = line.points[index];
          return value == null ? null : (
            <circle
              key={line.key}
              cx={layout.x(index)}
              cy={layout.y(value)}
              r={active ? 4.5 : 2.5}
              fill={line.colour}
              stroke="var(--background)"
              strokeWidth="1"
            />
          );
        })
      }
    />
  );
}
