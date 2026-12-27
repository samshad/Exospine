import { describe, expect, it } from 'vitest';

import { type Entry, type MinorUnits, signedEntryTax, type TaxRate, taxSideOf } from '../..';
import { standardEntry } from '../../__tests__/standard-entry-fixtures';

const taxed = (overrides: Partial<Entry> = {}): Entry =>
  standardEntry({ taxRate: 13000 as TaxRate, taxAmount: 130 as MinorUnits, ...overrides });

describe('taxSideOf', () => {
  it('collects on income and pays on an expense or no Category', () => {
    expect(taxSideOf('income')).toBe('collected');
    expect(taxSideOf('expense')).toBe('paid');
    expect(taxSideOf(null)).toBe('paid');
  });
});

describe('signedEntryTax', () => {
  it('gives the tax of a purchase and of a sale as stored', () => {
    expect(signedEntryTax(taxed(), 'expense')).toBe(130);
    expect(signedEntryTax(taxed({ direction: 'inflow' }), 'income')).toBe(130);
  });

  it('puts a minus on a purchase refund and on a sales refund', () => {
    expect(signedEntryTax(taxed({ direction: 'inflow' }), 'expense')).toBe(-130);
    expect(signedEntryTax(taxed({ direction: 'outflow' }), 'income')).toBe(-130);
  });

  it('gives 0 at 0%, and 0 rather than minus 0 on a Refund at 0%', () => {
    const zero = { taxRate: 0 as TaxRate, taxAmount: 0 as MinorUnits };
    expect(signedEntryTax(taxed(zero), 'expense')).toBe(0);
    expect(signedEntryTax(taxed({ ...zero, direction: 'inflow' }), 'expense')).toBe(0);
    expect(signedEntryTax(taxed({ taxAmount: null }), 'expense')).toBe(0);
  });

  it('gives none for an Entry with no tax', () => {
    expect(signedEntryTax(taxed({ taxRate: null, taxAmount: null }), 'expense')).toBeNull();
  });
});
