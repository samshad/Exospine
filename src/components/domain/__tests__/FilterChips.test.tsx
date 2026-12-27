import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FilterChips } from '../entry-filter/FilterChips';

const LONG = 'X'.repeat(100);
const chips = [
  { key: 'period', label: 'This month' },
  { key: 'search', label: LONG },
];

describe('FilterChips', () => {
  it('shows no x on any chip when there is no remove action', async () => {
    const onOpen = vi.fn();
    render(<FilterChips chips={chips} onOpen={onOpen} />);
    expect(screen.queryByRole('button', { name: /^Remove filter: / })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Filter: This month. Open filters' }));
    expect(onOpen).toHaveBeenCalledWith(chips[0]);
  });

  it('shows an x only on chips that can be removed', async () => {
    const onRemove = vi.fn();
    render(
      <FilterChips
        chips={chips}
        onOpen={vi.fn()}
        onRemove={onRemove}
        canRemove={(chip) => chip.key !== 'period'}
      />,
    );
    expect(screen.getAllByRole('button', { name: /^Remove filter: / })).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: `Remove filter: ${LONG}` }));
    expect(onRemove).toHaveBeenCalledWith(chips[1]);
  });

  it('says "Change dates" for the Dates chip', () => {
    render(<FilterChips chips={[{ key: 'dates', label: 'Dates: May' }]} onOpen={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Filter: Dates: May. Change dates' })).toBeVisible();
  });

  it('lets a long unbroken label wrap inside its chip', () => {
    render(<FilterChips chips={chips} onOpen={vi.fn()} onRemove={vi.fn()} />);
    const open = screen.getByRole('button', { name: `Filter: ${LONG}. Open filters` });
    expect(open).toHaveClass('min-w-0', '[overflow-wrap:anywhere]', 'whitespace-normal');
    expect(open.closest('li')).toHaveClass('min-w-0', 'max-w-full');
  });

  it('renders nothing for no chips and puts children at the end of the row', () => {
    const { container, rerender } = render(<FilterChips chips={[]} onOpen={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
    rerender(
      <FilterChips chips={chips} onOpen={vi.fn()}>
        <li>Tail</li>
      </FilterChips>,
    );
    expect(screen.getAllByRole('listitem').at(-1)).toHaveTextContent('Tail');
  });
});
