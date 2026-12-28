import {
  minorUnits,
  parseCurrencyCode,
  type CountableEntry,
  type CurrencyCode,
  type MinorUnits,
} from '..';

const cur = (c: string): CurrencyCode => {
  const r = parseCurrencyCode(c);
  if (!r.ok) throw new Error('bad code');
  return r.value;
};
export const m = (n: number): MinorUnits => {
  const r = minorUnits(n);
  if (!r.ok) throw new Error('bad amount');
  return r.value;
};
export const USD = cur('USD');
export const EUR = cur('EUR');

export function entry(
  over: Partial<Omit<CountableEntry, 'amount' | 'loanInterestAmount' | 'tax'>> & {
    amount?: number;
    loanInterestAmount?: number | null;
    tax?: number | null;
  },
): CountableEntry {
  const { amount = 1000, loanInterestAmount = null, tax = null, ...rest } = over;
  return {
    amount: m(amount),
    loanInterestAmount: loanInterestAmount === null ? null : m(loanInterestAmount),
    currency: USD,
    direction: 'outflow',
    status: 'posted',
    kind: 'standard',
    categoryKind: 'expense',
    tax: tax === null ? null : m(tax),
    ...rest,
  };
}
