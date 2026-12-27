import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ChartSlice } from '../chart-types';
import { ShareBars } from '../ShareBars';
import { TreemapChart } from '../TreemapChart';
import { stubWidth } from './charts-xy';

const LABEL = 'Food, $60.00 CAD, 60%';
const NAMED: ChartSlice[] = [
  { key: 'food', label: LABEL, name: 'Food', value: 60, colour: '#ff0000', amountText: '$60.00' },
  { key: 'rent', label: 'Rent, $40.00 CAD, 40%', name: 'Rent', value: 40, colour: '#0000ff' },
];

describe('share charts with a short slice name', () => {
  const original = globalThis.ResizeObserver;
  afterEach(() => {
    globalThis.ResizeObserver = original;
  });

  it.each([
    ['TreemapChart', TreemapChart],
    ['ShareBars', ShareBars],
  ])('%s draws the name on the part and keeps the label as its accessible name', (_, Chart) => {
    stubWidth(400);
    render(<Chart slices={NAMED} activeKey={null} onActive={vi.fn()} name="Shares" />);
    const food = screen.getByRole('button', { name: LABEL });
    expect(within(food).getByText('Food')).toBeInTheDocument();
    expect(within(food).queryByText(LABEL)).not.toBeInTheDocument();
  });
});
