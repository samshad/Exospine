import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { type PossibleDuplicate, parseCurrencyCode } from '@/domain';

import { ImportDuplicates } from '../components/ImportDuplicates';

const currency = parseCurrencyCode('CAD');
if (!currency.ok) throw new Error('no currency');

const row = (rowNumber: number, saved: PossibleDuplicate['saved']): PossibleDuplicate => ({
  key: String(rowNumber),
  rowNumber,
  date: '2026-01-10' as PossibleDuplicate['date'],
  title: `Bank ${String(rowNumber)}`,
  kind: 'standard',
  categoryName: null,
  amount: 500 as PossibleDuplicate['amount'],
  currency: currency.value,
  direction: 'outflow',
  accountName: 'Cash',
  saved,
  choice: null,
});

it('names an untitled saved Entry by what it is, and a titled one by its title (#748)', () => {
  render(
    <ImportDuplicates
      found={[
        row(2, { title: '', kind: 'transfer', categoryName: null }),
        row(3, { title: 'To savings', kind: 'transfer', categoryName: null }),
        row(4, { title: '', kind: 'loan-payment', categoryName: 'Debt' }),
        row(5, { title: '', kind: 'standard', categoryName: 'Food › Coffee' }),
      ]}
      onUpdateOverrides={vi.fn()}
    />,
  );
  expect(screen.getAllByText(/^Already saved as:/).map((line) => line.textContent)).toEqual([
    'Already saved as: Transfer',
    'Already saved as: To savings',
    'Already saved as: Loan payment',
    'Already saved as: Food › Coffee',
  ]);
});
