import { describe, expect, it } from 'vitest';

import { plotLayout, showsLabel } from '../chart-axis';

const series = [{ key: 'a', label: 'Spent', colour: '#111111', points: [100, 500] }];

describe('plotLayout', () => {
  it('keeps the least left gutter for short tick labels', () => {
    const layout = plotLayout({ labels: ['1', '2'], ticks: String }, series, undefined, 180, 390);
    expect(layout.left).toBe(56);
  });

  it('widens the left gutter to fit the widest tick label, so none is cut at the edge', () => {
    const ticks = (value: number) => `$${(value / 100).toFixed(2)} CAD`;
    const layout = plotLayout({ labels: ['1', '2'], ticks }, series, undefined, 180, 390);
    // "$5.00 CAD" is 9 characters at about 6 px each, right-aligned 6 px left of the plot.
    expect(layout.left - 6).toBeGreaterThanOrEqual(9 * 6);
    expect(layout.x(0)).toBeGreaterThan(layout.left);
  });

  it('leaves room for half of the last bottom label, so none is cut at the right edge', () => {
    const labels = Array.from({ length: 66 }, () => 'Dec 30');
    const layout = plotLayout({ labels, ticks: String }, series, undefined, 180, 262);
    const last = labels.findLastIndex((_, index) => showsLabel(index, layout.labelEvery));
    // "Dec 30" is 6 characters at about 6 px each, centred on its column.
    expect(layout.x(last) + 18).toBeLessThanOrEqual(262);
  });

  it('keeps the least right margin for short bottom labels', () => {
    const layout = plotLayout({ labels: ['Dec'], ticks: String }, series, undefined, 180, 262);
    expect(layout.right).toBe(12);
  });
});
