import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import type { ChartAxis, ChartSeries } from '../chart-types';
import type { ChartFrameProps } from '../ChartFrame';
import { sharedPointerTests } from './pointer-tests';

export const AXIS: ChartAxis = {
  labels: ['Mon', 'Tue', 'Wed', 'Thu'],
  ticks: (value) => `$${String(value)}`,
};

export const SERIES: ChartSeries[] = [
  { key: 'now', label: 'Spent', colour: '#111111', points: [10, -30, null, 50] },
  { key: 'prior', label: 'Last month', colour: '#999999', dash: '4 3', points: [5, 20, 25, null] },
];

type Chart = (props: ChartFrameProps) => React.JSX.Element;

/** Every observed element reports `width` CSS pixels, at once. */
export function stubWidth(width: number) {
  globalThis.ResizeObserver = class {
    private readonly callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
    }
    observe() {
      this.callback([{ contentRect: { width } } as ResizeObserverEntry], this);
    }
    unobserve() {
      /* none */
    }
    disconnect() {
      /* none */
    }
  };
}

/** The behaviour LineChart and BarChart share, run once per chart. */
export function sharedChartTests(Chart: Chart) {
  const original = globalThis.ResizeObserver;
  afterEach(() => {
    globalThis.ResizeObserver = original;
  });

  function setup(activeIndex: number | null = null) {
    const onActive = vi.fn();
    const view = render(
      <Chart
        axis={AXIS}
        series={SERIES}
        reference={{ label: 'Budget limit', value: 40 }}
        activeIndex={activeIndex}
        onActive={onActive}
        name="Trajectory"
        height={200}
      />,
    );
    return { onActive, view };
  }

  sharedPointerTests(() => setup(1).onActive, 'Trajectory', /^Thu/);

  it('is a named group whose columns are exposed as buttons, with a legend', () => {
    setup();
    const group = screen.getByRole('group', { name: 'Trajectory' });
    expect(screen.queryByRole('img')).toBeNull();
    expect(group).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Mon: Spent $10, Last month $5',
      'Tue: Spent $-30, Last month $20',
      'Wed: Last month $25',
      'Thu: Spent $50',
    ]);
    expect(screen.getByText('Last month')).toBeInTheDocument();
  });

  it('uses a whole point name from axis.names where given, else the label and values', () => {
    render(
      <Chart
        axis={{ ...AXIS, names: ['Week one, $10', 'Week two, $-30'] }}
        series={SERIES}
        activeIndex={null}
        onActive={vi.fn()}
        name="Named"
        height={200}
      />,
    );
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Week one, $10',
      'Week two, $-30',
      'Wed: Last month $25',
      'Thu: Spent $50',
    ]);
  });

  it('fills the width from a viewBox and takes its height from the prop', () => {
    const { view } = setup();
    const svg = view.container.querySelector('svg');
    expect(svg?.getAttribute('viewBox')).toMatch(/^0 0 \d+ 200$/);
    expect(svg?.getAttribute('preserveAspectRatio')).toBeNull();
  });

  it('draws at the measured width, so the height stays the prop in pixels at any width', async () => {
    stubWidth(390.4);
    const { view } = setup();
    await waitFor(() => {
      expect(view.container.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 390 200');
    });
  });

  it('draws one dashed reference line with its label and a zero line for negatives', () => {
    const { view } = setup();
    const reference = screen.getByTestId('reference-line');
    expect(reference.querySelector('line')?.getAttribute('stroke-dasharray')).toBeTruthy();
    // Its name is text in the key, first, so it never lies on a bar and a screen reader hears it.
    expect(within(screen.getByRole('group')).queryByText('Budget limit')).toBeNull();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Budget limit',
      'Spent',
      'Last month',
    ]);
    expect(view.container.querySelectorAll('[data-testid="reference-line"]')).toHaveLength(1);
    const zero = screen.getByTestId('zero-line').getAttribute('y1');
    const ticks = [...view.container.querySelectorAll('text')].map((t) => t.textContent);
    expect(ticks).toContain('$0');
    expect(ticks).toContain('$-40');
    expect(Number(zero)).toBeLessThan(200);
  });

  it('names only the reference line in the key when the legend is off', () => {
    const chart = (reference?: ChartFrameProps['reference']) => (
      <Chart
        axis={AXIS}
        series={SERIES}
        reference={reference}
        activeIndex={null}
        onActive={vi.fn()}
        name="History"
        height={200}
        legend={false}
      />
    );
    const view = render(chart({ label: 'Average $5.00 CAD', value: 5 }));
    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['Average $5.00 CAD']);
    expect(items[0]?.querySelector('line')).toHaveAttribute('stroke-dasharray', '5 4');
    view.rerender(chart());
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('has a roving tabindex that follows the active column', () => {
    setup(3);
    const tabs = screen.getAllByRole('button').map((b) => b.getAttribute('tabindex'));
    expect(tabs).toEqual(['-1', '-1', '-1', '0']);
  });

  it('starts the tab stop on the first column with nothing active', () => {
    setup();
    expect(screen.getAllByRole('button')[0]).toHaveAttribute('tabindex', '0');
  });

  it('calls onActive on focus, hover and tap', async () => {
    const { onActive } = setup();
    await userEvent.tab();
    expect(onActive).toHaveBeenLastCalledWith(0);
    await userEvent.hover(screen.getByRole('button', { name: /^Wed/ }));
    expect(onActive).toHaveBeenLastCalledWith(2);
    await userEvent.click(screen.getByRole('button', { name: /^Tue/ }));
    expect(onActive).toHaveBeenLastCalledWith(1);
  });

  it('moves with the arrows, wrapping, and Enter, Space and Escape act', async () => {
    const { onActive } = setup();
    await userEvent.tab();
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getAllByRole('button')[3]).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getAllByRole('button')[0]).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onActive).toHaveBeenLastCalledWith(0);
    await userEvent.keyboard(' ');
    expect(onActive).toHaveBeenLastCalledWith(0);
    await userEvent.keyboard('{Escape}');
    expect(onActive).toHaveBeenLastCalledWith(null);
  });

  it('clears the highlight when the focus leaves the chart, not between its columns', async () => {
    const { onActive } = setup(1);
    screen.getByRole('button', { name: /^Mon/ }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: /^Tue/ })).toHaveFocus();
    expect(onActive).not.toHaveBeenCalledWith(null);
    await userEvent.tab();
    expect(document.body).toHaveFocus();
    expect(onActive).toHaveBeenLastCalledWith(null);
  });
}
