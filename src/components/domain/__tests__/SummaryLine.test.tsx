import {
  buildCurrencyRegistry,
  type CurrencyCode,
  type CurrencyTotals,
  DEFAULT_FORMATTING_SETTINGS,
  summaryRows,
} from '@/domain';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FormattingContext, type FormattingContextValue } from '../formatting-context';
import { SummaryLine } from '../SummaryLine';

const built = buildCurrencyRegistry([{ code: 'XYZ', name: 'Coin', exponent: 2, symbol: 'X' }]);
if (!built.ok) throw new Error(built.error);
const registry = built.value;
const context: FormattingContextValue = {
  settings: DEFAULT_FORMATTING_SETTINGS,
  marks: { decimal: '.', thousands: ',' },
  olderMarks: { decimal: '.', thousands: ',' },
  ready: true,
  currencies: registry.all(),
  registry,
  findCurrency: (code) => {
    const found = registry.find(code);
    if (!found.ok) throw new Error(found.error);
    return found.value;
  },
};

const taxOnly = (currency: string): CurrencyTotals => ({
  currency: currency as CurrencyCode,
  income: 0,
  expense: 0,
  net: 0,
  correctionsIn: null,
  correctionsOut: null,
  taxOnly: true,
  taxPayments: 12345,
});

function textOf(totals: readonly CurrencyTotals[]): string {
  render(
    <FormattingContext.Provider value={context}>
      <SummaryLine rows={summaryRows(totals)} />
    </FormattingContext.Provider>,
  );
  return screen.getByRole('group').textContent.replaceAll('\u00a0', ' ');
}

describe('SummaryLine tax payments (#706)', () => {
  it.each([
    ['JPY', '12,345'],
    ['KWD', '12.345'],
    ['XYZ', '123.45'],
  ])('writes the amount in %s with its own decimals and nothing else', (code, amount) => {
    const text = textOf([taxOnly(code)]);
    expect(text).toContain('Tax payments ');
    expect(text).toContain(amount);
    expect(text).not.toMatch(/Income|Expense|Net|Tax refunds/);
  });

  it('indents the tax line under a line of figures only', () => {
    const beside: CurrencyTotals = {
      currency: 'CAD' as CurrencyCode,
      income: 100,
      expense: 0,
      net: 100,
      correctionsIn: null,
      correctionsOut: null,
      taxPayments: 5,
    };
    textOf([beside, taxOnly('JPY')]);
    const lines = screen.getAllByText(/Tax payments/);
    expect(lines.map((line) => line.classList.contains('border-l-2'))).toEqual([true, false]);
  });
});
