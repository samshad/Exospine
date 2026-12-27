import {
  currencyInfoFor,
  parseTaxRateId,
  taxRateFromThousandths,
  utcMillis,
  type CurrencyCode,
  type MinorUnits,
  type NumberMarks,
  type StoredTax,
  type TaxRate,
  type TaxRateRecord,
  type TaxRateSnapshot,
} from '../..';

export const POINT: NumberMarks = { decimal: '.', thousands: ',' };
export const COMMA: NumberMarks = { decimal: ',', thousands: ' ' };
export const CAD = currencyInfoFor('CAD' as CurrencyCode);
export const JPY = currencyInfoFor('JPY' as CurrencyCode);

export const cents = (n: number): MinorUnits => n as MinorUnits;

export function rateOf(thousandths: number): TaxRate {
  const r = taxRateFromThousandths(thousandths);
  if (!r.ok) throw new Error('bad rate');
  return r.value;
}

export const snapshot = (
  thousandths: number,
  label = 'HST',
  rateId: string | null = 'hst',
): TaxRateSnapshot => ({ rateId, label, rate: rateOf(thousandths) });

export function record(
  id: string,
  name: string,
  label: string,
  thousandths: number,
  over: Partial<TaxRateRecord> = {},
): TaxRateRecord {
  const parsed = parseTaxRateId(id);
  if (!parsed.ok) throw new Error('bad id');
  return {
    id: parsed.value,
    name,
    label,
    rate: rateOf(thousandths),
    isDefault: false,
    isArchived: false,
    sortOrder: 0,
    createdAt: utcMillis(1),
    updatedAt: utcMillis(1),
    ...over,
  };
}

export const storedTax = (over: Partial<StoredTax> = {}): StoredTax => ({
  kind: 'standard',
  amount: cents(1140),
  currency: 'CAD' as CurrencyCode,
  taxRateId: null,
  taxLabel: null,
  taxRate: null,
  taxAmount: null,
  taxIsManual: false,
  ...over,
});
