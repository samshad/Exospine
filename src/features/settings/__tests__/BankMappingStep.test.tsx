import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { guessBankColumnMap, parseCsvText } from '@/domain';

import { BankMappingStep } from '../components/BankMappingStep';

describe('BankMappingStep column pickers (#693)', () => {
  it('asks for a column where one is needed, and says "None" where none is a choice', () => {
    const table = parseCsvText('12/25/2026,Fuel,45.00');
    if (!table.ok) throw new Error(table.error);
    render(
      <BankMappingStep
        fileName="bank.csv"
        headers={table.value.headers}
        rowCount={table.value.rows.length}
        bankMap={guessBankColumnMap(table.value)}
        error={null}
        onUpdateBankMap={vi.fn()}
        onContinue={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    for (const name of ['Date', 'Amount']) {
      expect(screen.getByRole('combobox', { name })).toHaveTextContent('Select column');
    }
    expect(screen.getByRole('combobox', { name: 'Title' })).toHaveTextContent('None');
  });
});
