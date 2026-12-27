import { describe, expect, it } from 'vitest';
import { minorUnits, parseTaxRate, validateTaxFields, type MinorUnits, type TaxRate } from '../..';

const m = (n: number): MinorUnits => {
  const r = minorUnits(n);
  if (!r.ok) throw new Error('bad amount');
  return r.value;
};
const rate = (text: string): TaxRate => {
  const r = parseTaxRate(text);
  if (!r.ok) throw new Error(`bad rate ${text}`);
  return r.value;
};

describe('validateTaxFields', () => {
  it('accepts tax within the amount with a rate, or by hand', () => {
    expect(
      validateTaxFields({
        amount: m(1000),
        taxRate: rate('13'),
        taxAmount: m(115),
        taxIsManual: false,
      }),
    ).toEqual({ ok: true, value: true });
    expect(
      validateTaxFields({ amount: m(1000), taxRate: null, taxAmount: m(100), taxIsManual: true }),
    ).toEqual({ ok: true, value: true });
    expect(
      validateTaxFields({ amount: m(1000), taxRate: null, taxAmount: null, taxIsManual: false }),
    ).toEqual({ ok: true, value: true });
  });

  it('refuses tax larger than the amount', () => {
    expect(
      validateTaxFields({
        amount: m(1000),
        taxRate: rate('13'),
        taxAmount: m(1100),
        taxIsManual: false,
      }),
    ).toEqual({ ok: false, error: 'tax-exceeds-amount' });
  });

  it('refuses a rate with no tax amount', () => {
    expect(
      validateTaxFields({
        amount: m(1000),
        taxRate: rate('13'),
        taxAmount: null,
        taxIsManual: false,
      }),
    ).toEqual({ ok: false, error: 'rate-without-amount' });
  });

  it('refuses a tax amount with no rate that was not entered by hand', () => {
    expect(
      validateTaxFields({ amount: m(1000), taxRate: null, taxAmount: m(100), taxIsManual: false }),
    ).toEqual({ ok: false, error: 'amount-without-rate' });
  });
});
