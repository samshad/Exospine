import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TreemapChart } from '../TreemapChart';
import { stubWidth } from './charts-xy';
import { SHARE_SLICES, sharedShareTests } from './share-tests';

describe('TreemapChart', () => {
  const original = globalThis.ResizeObserver;
  afterEach(() => {
    globalThis.ResizeObserver = original;
  });

  sharedShareTests(TreemapChart);

  it('is 200 px high and shows name and percent inside a box that fits', () => {
    stubWidth(400);
    render(<TreemapChart slices={SHARE_SLICES} activeKey={null} onActive={vi.fn()} name="Boxes" />);
    expect(screen.getByRole('group', { name: 'Boxes' })).toHaveAttribute('viewBox', '0 0 400 200');
    const food = screen.getByRole('button', { name: 'Food' });
    expect(within(food).getByText('Food')).toBeInTheDocument();
    expect(within(food).getByText('60%')).toBeInTheDocument();
  });

  it('leaves the text out of a box too small for it', () => {
    stubWidth(400);
    render(
      <TreemapChart
        slices={[
          { key: 'big', label: 'Big', value: 99, colour: '#111111' },
          { key: 'tiny', label: 'Tiny', value: 1, colour: '#222222' },
        ]}
        activeKey={null}
        onActive={vi.fn()}
        name="Boxes"
      />,
    );
    expect(
      within(screen.getByRole('button', { name: 'Big' })).getByText('Big'),
    ).toBeInTheDocument();
    expect(within(screen.getByRole('button', { name: 'Tiny' })).queryByText('Tiny')).toBeNull();
  });
});
