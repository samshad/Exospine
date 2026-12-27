import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ChartTable } from '../ChartTable';

describe('ChartTable', () => {
  it('is a real table with a caption and scoped headers', () => {
    render(
      <ChartTable
        caption="Category breakdown"
        columns={['Category', 'Spent']}
        rows={[
          { key: 'a', cells: ['Food', '$10.00'] },
          { key: 'b', cells: ['Refunds', '-$5.00'] },
        ]}
      />,
    );
    const table = screen.getByRole('table', { name: 'Category breakdown' });
    expect(table.querySelector('caption')?.textContent).toBe('Category breakdown');
    expect(within(table).getByRole('columnheader', { name: 'Spent' })).toHaveAttribute(
      'scope',
      'col',
    );
    const rowHeader = within(table).getByRole('rowheader', { name: 'Refunds' });
    expect(rowHeader).toHaveAttribute('scope', 'row');
    expect(within(table).getByRole('cell', { name: '-$5.00' })).toBeInTheDocument();
  });

  it('spaces its columns, so many columns never run together', () => {
    render(
      <ChartTable
        caption="Period trend"
        columns={['Period', 'Spent', 'Groceries']}
        rows={[{ key: 'a', cells: ['Aug 1', '$10.00', '$2.00'] }]}
      />,
    );
    expect(screen.getByRole('columnheader', { name: 'Groceries' })).toHaveClass('ps-3');
    expect(screen.getByRole('cell', { name: '$2.00' })).toHaveClass('ps-3');
  });
});
