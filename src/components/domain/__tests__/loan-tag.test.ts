import { describe, expect, it } from 'vitest';

import { standardEntry } from '../../../domain/__tests__/standard-entry-fixtures';
import type { MinorUnits } from '@/domain';

import { entryTagLabel, refundTagLabel } from '../loan-tag';

describe('refundTagLabel', () => {
  const amount = 500 as MinorUnits;

  it('names a Refund by its Side', () => {
    const incomeRefund = standardEntry({ direction: 'outflow', amount });
    const expenseRefund = standardEntry({ direction: 'inflow', amount });
    expect(refundTagLabel(incomeRefund, 'income')).toBe('Sales refund');
    expect(refundTagLabel(expenseRefund, 'expense')).toBe('Purchase refund');
  });

  it('gives a normal row the tag Entries gives', () => {
    expect(refundTagLabel(standardEntry({ direction: 'outflow', amount }), 'expense')).toBeNull();
    expect(refundTagLabel(standardEntry({ direction: 'inflow', amount }), 'income')).toBeNull();
    expect(refundTagLabel(standardEntry({ kind: 'loan-payment' }), null)).toBe('Loan payment');
  });

  it('keeps Transfer for a Transfer', () => {
    expect(refundTagLabel(standardEntry({ kind: 'transfer', categoryId: null }), null)).toBe(
      'Transfer',
    );
  });
});

describe('entryTagLabel', () => {
  it('names a Transfer and a Balance correction', () => {
    expect(entryTagLabel({ kind: 'transfer', direction: 'outflow' })).toBe('Transfer');
    expect(entryTagLabel({ kind: 'balance-correction', direction: 'outflow' })).toBe(
      'Balance correction',
    );
  });

  it('names the three loan kinds', () => {
    expect(entryTagLabel({ kind: 'loan-principal', direction: 'outflow' })).toBe('Loan');
    expect(entryTagLabel({ kind: 'loan-payment', direction: 'outflow' })).toBe('Loan payment');
    expect(entryTagLabel({ kind: 'loan-forgiveness', direction: 'outflow' })).toBe('Forgiven');
  });

  it('gives a Standard Entry no tag', () => {
    expect(entryTagLabel({ kind: 'standard', direction: 'outflow' })).toBeNull();
  });
});
