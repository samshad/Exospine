import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LineChart } from '../LineChart';
import { AXIS, SERIES, sharedChartTests } from './charts-xy';

describe('LineChart', () => {
  sharedChartTests(LineChart);

  it('leaves the legend out when asked', () => {
    const props = {
      axis: AXIS,
      series: SERIES,
      activeIndex: null,
      onActive: () => undefined,
      name: 'T',
      height: 200,
    };
    const { rerender } = render(<LineChart {...props} />);
    expect(screen.getByText('Last month')).toBeVisible();
    rerender(<LineChart {...props} legend={false} />);
    expect(screen.queryByText('Last month')).not.toBeInTheDocument();
  });

  it('breaks the line at a null point and dashes a series by its dash', () => {
    const { container } = render(
      <LineChart
        axis={AXIS}
        series={SERIES}
        activeIndex={null}
        onActive={() => undefined}
        name="Trajectory"
        height={200}
      />,
    );
    const paths = [...container.querySelectorAll('path')];
    expect(paths).toHaveLength(2);
    expect(paths[0]?.getAttribute('d')?.match(/M/g)).toHaveLength(2);
    expect(paths[0]?.getAttribute('stroke-dasharray')).toBeNull();
    expect(paths[1]?.getAttribute('stroke-dasharray')).toBe('4 3');
  });
});
