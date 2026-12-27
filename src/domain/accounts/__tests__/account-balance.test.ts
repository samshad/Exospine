import { describe, expect, it } from 'vitest';
import {
  balanceTotalsByCurrency,
  parseCurrencyCode,
  type Account,
  type AccountId,
  type CurrencyCode,
  type TotalAmount,
} from '../..';

const cur = (t: string): CurrencyCode => {
  const c = parseCurrencyCode(t);
  if (!c.ok) throw new Error(t);
  return c.value;
};
const acc = (id: string, currency: string, isClosed = false): Account => ({
  id: id as AccountId,
  name: id,
  type: 'checking',
  last4: null,
  currency: cur(currency),
  defaultBookId: null,
  colour: null,
  sortOrder: 0,
  isDefault: false,
  isClosed,
});

describe('balanceTotalsByCurrency', () => {
  it('totals per currency and skips Closed Accounts', () => {
    const accounts = [acc('a', 'USD'), acc('b', 'USD'), acc('c', 'USD', true), acc('d', 'CAD')];
    const balances = new Map<AccountId, number>([
      ['a' as AccountId, 100],
      ['b' as AccountId, -30],
      ['c' as AccountId, 5000],
      ['d' as AccountId, 7],
    ]);
    expect(balanceTotalsByCurrency(accounts, balances)).toEqual([
      { currency: 'CAD', amount: 7 },
      { currency: 'USD', amount: 70 },
    ]);
  });
});

describe('balanceTotalsByCurrency too large', () => {
  it('makes a currency too large when one balance is, or the sum overflows', () => {
    const max = Number.MAX_SAFE_INTEGER;
    const accounts = [
      acc('a', 'USD'),
      acc('b', 'USD'),
      acc('c', 'CAD'),
      acc('d', 'CAD'),
      acc('e', 'EUR'),
    ];
    const balances = new Map<AccountId, TotalAmount>([
      ['a' as AccountId, 'too-large'],
      ['b' as AccountId, 5],
      ['c' as AccountId, max],
      ['d' as AccountId, 1],
      ['e' as AccountId, 9],
    ]);
    expect(balanceTotalsByCurrency(accounts, balances)).toEqual([
      { currency: 'CAD', amount: 'too-large' },
      { currency: 'EUR', amount: 9 },
      { currency: 'USD', amount: 'too-large' },
    ]);
  });
});
