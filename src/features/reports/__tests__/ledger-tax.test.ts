import type { Entry, MinorUnits, TaxRate } from '@/domain';
import { describe, expect, it } from 'vitest';

import { EUR, standardEntry } from '../../../domain/__tests__/standard-entry-fixtures';
import { cardEntry, ledgerTaxFigures, shownAmount } from '../model/ledger-tax';

const units = (value: number) => value as MinorUnits;
const entry = (over: Partial<Entry> = {}) =>
  standardEntry({
    amount: units(11300),
    equivalentAmount: units(9000),
    equivalentCurrency: EUR,
    ...over,
  });
const taxed = (tax: number) => entry({ taxRate: 13000 as TaxRate, taxAmount: units(tax) });
const rowOf = (e: Entry) => ({ entry: e, ...ledgerTaxFigures(e, 'expense') });

describe('ledgerTaxFigures', () => {
  it('takes the tax off the amount and names its side', () => {
    expect(ledgerTaxFigures(taxed(1300), 'expense')).toEqual({
      tax: { side: 'paid', amount: 1300 },
      preTax: 10000,
    });
    expect(ledgerTaxFigures(taxed(1300), 'income').tax?.side).toBe('collected');
  });

  it('shows the full amount before tax for an Entry with no tax', () => {
    expect(ledgerTaxFigures(entry(), 'expense')).toEqual({ tax: null, preTax: 11300 });
  });

  it.each(['transfer', 'balance-correction', 'loan-payment', 'loan-forgiveness'] as const)(
    'shows the full amount for a %s, whatever tax is stored on it, as the total does',
    (kind) => {
      const row = rowOf({ ...taxed(1300), kind });
      expect(row).toMatchObject({ tax: null, preTax: 11300 });
      expect(cardEntry(row, 'pre-tax')).toBe(row.entry);
    },
  );

  it('has no amount before tax when the tax is above the amount', () => {
    expect(ledgerTaxFigures(taxed(20000), 'expense')).toEqual({
      tax: { side: 'paid', amount: 20000 },
      preTax: null,
    });
  });
});

describe('shownAmount', () => {
  it('signs an unpaired line by its Direction, with a plus on money in', () => {
    const line = (direction: Entry['direction']) => ({ entry: entry({ direction }), pair: null });
    expect(shownAmount(line('inflow'), units(11300))).toEqual({ value: 11300, plusSign: true });
    expect(shownAmount(line('outflow'), units(11300))).toEqual({ value: -11300, plusSign: true });
  });

  it('leaves a paired Transfer unsigned', () => {
    const line = { entry: entry({ direction: 'outflow' }), pair: {} };
    expect(shownAmount(line, units(11300))).toEqual({ value: 11300, plusSign: false });
  });
});

describe('cardEntry', () => {
  it('is the Entry itself in Full Total', () => {
    const row = rowOf(taxed(1300));
    expect(cardEntry(row, 'full')).toBe(row.entry);
  });

  it('shows a taxed Entry before tax, with no equivalent', () => {
    const row = rowOf(taxed(1300));
    expect(cardEntry(row, 'pre-tax')).toEqual({
      ...row.entry,
      amount: 10000,
      equivalentAmount: null,
      equivalentCurrency: null,
    });
    expect(row.entry.amount).toBe(11300);
  });

  it('leaves an untaxed Entry and one whose tax is above the amount as they are', () => {
    for (const row of [rowOf(entry()), rowOf(taxed(20000))]) {
      expect(cardEntry(row, 'pre-tax')).toBe(row.entry);
    }
  });
});
