import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BarChart } from '../BarChart';
import { AXIS, SERIES, sharedChartTests, stubWidth } from './charts-xy';

describe('BarChart', () => {
  sharedChartTests(BarChart);

  it('puts the series side by side per index and sends a negative bar down from zero', () => {
    const { container, getByTestId } = render(
      <BarChart
        axis={AXIS}
        series={SERIES}
        activeIndex={null}
        onActive={() => undefined}
        name="Trend"
        height={200}
      />,
    );
    const zero = Number(getByTestId('zero-line').getAttribute('y1'));
    const groups = [...container.querySelectorAll('g[role="button"]')];
    const first = [...(groups[0]?.querySelectorAll('rect:not(.hit)') ?? [])];
    expect(first).toHaveLength(2);
    const [a, b] = first.map((r) => Number(r.getAttribute('x')));
    expect(b).toBeGreaterThan(a ?? 0);
    const negative = groups[1]?.querySelector('rect:not(.hit)');
    expect(Number(negative?.getAttribute('y'))).toBeCloseTo(zero);
    expect(groups[2]?.querySelectorAll('rect:not(.hit)')).toHaveLength(1);
  });

  it('gives a bar its own colour from pointColours, else the series colour', () => {
    const coloured = SERIES.map((line, at) =>
      at === 0 ? { ...line, pointColours: [undefined, 'red'] } : line,
    );
    const { container } = render(
      <BarChart
        axis={AXIS}
        series={coloured}
        activeIndex={null}
        onActive={() => undefined}
        name="Trend"
        height={200}
      />,
    );
    const groups = [...container.querySelectorAll('g[role="button"]')];
    const fills = (at: number) =>
      [...(groups[at]?.querySelectorAll('rect:not(.hit)') ?? [])].map((r) =>
        r.getAttribute('fill'),
      );
    expect(fills(0)).toEqual(['#111111', '#999999']);
    expect(fills(1)).toEqual(['red', '#999999']);
  });

  it('labels only every labelStep-th index, widening the step on a narrow chart', () => {
    const days = Array.from({ length: 30 }, (_, at) => String(at + 1));
    const axis = { labels: days, ticks: (value: number) => `$${String(value)}`, labelStep: 5 };
    const series = [{ key: 'a', label: 'A', colour: '#111111', points: days.map(() => 10) }];
    const shown = () =>
      [...document.querySelectorAll('svg text')]
        .map((t) => t.textContent)
        .filter((t) => days.includes(t));
    const draw = (width: number) => {
      stubWidth(width);
      return render(
        <BarChart
          axis={axis}
          series={series}
          activeIndex={null}
          onActive={() => undefined}
          name="Days"
          height={160}
        />,
      );
    };
    const wide = draw(900);
    expect(shown()).toEqual(['5', '10', '15', '20', '25', '30']);
    wide.unmount();
    draw(200);
    expect(shown()).toEqual(['10', '20', '30']);
  });
});
