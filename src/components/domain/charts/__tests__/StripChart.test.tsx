import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { StripChart } from '../StripChart';
import { SHARE_SLICES, sharedShareTests } from './share-tests';

describe('StripChart', () => {
  sharedShareTests(StripChart);

  it('draws one 24 px bar with parts left to right in slice order, as wide as their values', () => {
    render(<StripChart slices={SHARE_SLICES} activeKey={null} onActive={vi.fn()} name="Strip" />);
    expect(screen.getByRole('group', { name: 'Strip' })).toHaveAttribute('height', '24');
    const rects = screen
      .getAllByRole('button')
      .map((part) => part.querySelector('rect'))
      .map((rect) => ({
        x: Number(rect?.getAttribute('x')),
        w: Number(rect?.getAttribute('width')),
      }));
    expect(rects).toEqual([
      { x: 0, w: 60 },
      { x: 60, w: 30 },
      { x: 90, w: 10 },
    ]);
  });
});
