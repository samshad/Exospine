import type { EntryId } from '@/domain';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';

import { TaxedEntries } from '../components/TaxedEntries';
import type { TaxedEntriesData, TaxedEntryRowData } from '../model/taxed-entry-row';

const row: TaxedEntryRowData = {
  id: 'e1' as EntryId,
  title: 'Paint',
  date: 'Dec 5, 2026',
  book: 'Studio',
  taxBadge: 'HST 13%',
  refundBadge: 'Purchase refund',
  preTax: '-$100.00',
  taxWord: 'Tax paid',
  tax: '-$13.00',
};

function open(rows: readonly TaxedEntryRowData[] = [row]) {
  const data: TaxedEntriesData = {
    countText: '1 entry',
    rows,
    hasMore: false,
    moreFailed: false,
    onMore: () => undefined,
  };
  const router = createMemoryRouter([{ path: '*', element: <TaxedEntries data={data} /> }], {
    initialEntries: ['/reports/tax?book=all'],
  });
  render(<RouterProvider router={router} />);
  return router;
}

/** The row's whole text, in reading order. */
const rowText = () => screen.getByRole('button').textContent;

describe('TaxedEntries', () => {
  it('is a section named "Taxed entries" with the count', () => {
    open();
    const section = screen.getByRole('region', { name: 'Taxed entries' });
    expect(within(section).getByRole('heading', { level: 3 })).toHaveTextContent('Taxed entries');
    expect(within(section).getByText('1 entry')).toBeInTheDocument();
    expect(within(section).getAllByRole('listitem')).toHaveLength(1);
  });

  it('reads title, date, Book, badges, then figures', () => {
    open();
    expect(rowText()).toBe(
      'PaintDec 5, 2026StudioHST 13%Purchase refundPre-tax -$100.00Tax paid -$13.00',
    );
  });

  it('leaves out the Book, refund badge and "Pre-tax" it does not have', () => {
    open([{ ...row, book: null, refundBadge: null, preTax: null }]);
    expect(rowText()).toBe('PaintDec 5, 2026HST 13%Tax paid -$13.00');
  });

  it('opens the Entry over the report', async () => {
    const router = open();
    await userEvent.click(screen.getByRole('button'));
    expect(router.state.location.pathname).toBe('/entries/e1');
    expect(router.state.location.state).toMatchObject({ background: '/reports/tax?book=all' });
  });
});
