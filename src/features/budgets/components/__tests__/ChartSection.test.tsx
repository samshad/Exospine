import { ChartTable } from '@/components/domain/charts';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ChartSection } from '../ChartSection';

describe('ChartSection', () => {
  it('scrolls a wide table inside the screen-reader-only box itself, so it never widens the page or adds a hidden keyboard stop', () => {
    render(
      <ChartSection
        title="Period trend"
        table={
          <ChartTable
            caption="Period trend"
            columns={['Period', 'Spent', 'Groceries']}
            rows={[{ key: 'a', cells: ['Aug 1', '$10.00', '$2.00'] }]}
          />
        }
      >
        <div />
      </ChartSection>,
    );
    const box = screen.getByRole('table').parentElement;
    expect(box).toHaveClass('overflow-x-auto', 'min-[928px]:sr-only');
  });
});
