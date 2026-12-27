import {
  type CurrencyCode,
  type Entry,
  type MinorUnits,
  signedAmount,
  signedEntryTax,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { standardEntry, USD } from '../../../domain/__tests__/standard-entry-fixtures';
import { cardEntry, ledgerTaxFigures, shownAmount } from '../model/ledger-tax';

const start = {
  kind: 'loan-principal',
  amount: 115000,
  taxAmount: 15000,
  taxRate: 15000,
} as unknown as Entry;

describe('the line of a financed start', () => {
  it('has tax paid and takes that tax off its share of the net before tax', () => {
    expect(ledgerTaxFigures(start, null, true)).toEqual({
      tax: { side: 'paid', amount: 15000 },
      preTax: 15000,
    });
    expect(signedEntryTax(start, null, true)).toBe(15000);
  });

  it('has no tax when it is not a financed start', () => {
    expect(ledgerTaxFigures(start, null)).toEqual({ tax: null, preTax: 115000 });
  });
});

describe('the Pre-tax amounts of one month, with their signs', () => {
  const CAD = 'CAD' as CurrencyCode;
  const taxed = (over: Partial<Entry>) =>
    standardEntry({ taxRate: start.taxRate, currency: CAD, ...over });
  const row = (entry: Entry, financed = false) => ({
    entry,
    pair: null,
    ...ledgerTaxFigures(entry, entry.direction === 'inflow' ? 'income' : 'expense', financed),
  });
  const purchase = row(
    taxed({ amount: 23000 as MinorUnits, taxAmount: 3000 as MinorUnits, direction: 'outflow' }),
  );
  const sale = row(
    taxed({ amount: 11300 as MinorUnits, taxAmount: 1300 as MinorUnits, direction: 'inflow' }),
  );
  const financedRow = row(taxed({ ...start, direction: 'inflow' }), true);
  const dollarStart = row(taxed({ ...start, direction: 'inflow', currency: USD }), true);

  type Row = ReturnType<typeof row>;
  const inTable = (line: Row) => shownAmount(line, line.preTax ?? (0 as MinorUnits)).value;
  const onCard = (line: Row) => {
    const drawn = cardEntry(line, 'pre-tax');
    return signedAmount(drawn, drawn.direction).amount;
  };

  it.each([
    ['table', inTable],
    ['card', onCard],
  ])('add up to the net before tax in the %s', (_view, shown) => {
    const month = [purchase, sale, financedRow, dollarStart];
    const net = (lines: readonly Row[], currency: CurrencyCode) =>
      lines
        .filter((line) => line.entry.currency === currency)
        .reduce((total, line) => total + shown(line), 0);
    expect(month.map(shown)).toEqual([-20000, 10000, 15000, 15000]);
    // The net before tax with no sale, then with it.
    expect(net([purchase, financedRow, dollarStart], CAD)).toBe(-5000);
    expect(net(month, CAD)).toBe(5000);
    // US dollars hold only a start.
    expect(net(month, USD)).toBe(15000);
  });
});
