import { describe, expect, it } from 'vitest';
import {
  createCurrencyRegistry,
  mainCurrencyFirst,
  orderCurrencies,
  parseCurrencyCode,
  type CurrencyCode,
} from '../..';

const code = (t: string): CurrencyCode => {
  const r = parseCurrencyCode(t);
  if (!r.ok) throw new Error(t);
  return r.value;
};
const made = createCurrencyRegistry([{ code: 'ABC', name: 'Abc', symbol: 'A', exponent: 2 }]);
if (!made.ok) throw new Error(made.error);
const all = made.value.all();
const codes = (list: readonly { code: string }[]) => list.map((c) => c.code);

describe('orderCurrencies', () => {
  it('puts the Main Currency first, then Account currencies A to Z, then the rest', () => {
    const ordered = orderCurrencies(all, [code('USD'), code('EUR'), code('USD')], code('CAD'));
    expect(codes(ordered).slice(0, 3)).toEqual(['CAD', 'EUR', 'USD']);
    const rest = codes(ordered).slice(3);
    expect(rest).toEqual(codes(all).filter((c) => !['CAD', 'EUR', 'USD'].includes(c)));
  });

  it('lists the Main Currency once when an Account also uses it', () => {
    const ordered = codes(orderCurrencies(all, [code('CAD'), code('AED')], code('CAD')));
    expect(ordered.slice(0, 2)).toEqual(['CAD', 'AED']);
    expect(ordered.filter((c) => c === 'CAD')).toHaveLength(1);
  });

  it('lists a Custom currency in use with the used ones', () => {
    const ordered = codes(orderCurrencies(all, [code('USD'), code('ABC')], code('CAD')));
    expect(ordered.slice(0, 3)).toEqual(['CAD', 'ABC', 'USD']);
    expect(ordered).toHaveLength(all.length);
  });

  it('starts with Account currencies when there is no Main Currency', () => {
    const ordered = codes(orderCurrencies(all, [code('USD'), code('EUR')], null));
    expect(ordered.slice(0, 2)).toEqual(['EUR', 'USD']);
    expect(ordered).toHaveLength(all.length);
  });

  it('leads with a Main Currency other than CAD', () => {
    const ordered = codes(orderCurrencies(all, [code('USD'), code('EUR')], code('USD')));
    expect(ordered.slice(0, 2)).toEqual(['USD', 'EUR']);
    expect(ordered.filter((c) => c === 'USD')).toHaveLength(1);
  });

  it('keeps the used-first order inside a shorter list', () => {
    const shorter = all.filter((c) => ['AED', 'EUR', 'USD'].includes(c.code));
    expect(codes(orderCurrencies(shorter, [code('USD')], code('CAD')))).toEqual([
      'USD',
      'AED',
      'EUR',
    ]);
  });
});

describe('mainCurrencyFirst', () => {
  const rows = ['USD', 'CAD', 'EUR', 'AUD'].map((c) => ({ currency: code(c) }));
  const codes = (main: CurrencyCode | null | undefined) =>
    mainCurrencyFirst(rows, main).map((r) => r.currency);

  it('puts the Main Currency first, then A to Z', () => {
    expect(codes(code('USD'))).toEqual(['USD', 'AUD', 'CAD', 'EUR']);
  });
  it('is plain A to Z with no Main Currency, or one that has no row', () => {
    expect(codes(null)).toEqual(['AUD', 'CAD', 'EUR', 'USD']);
    expect(codes(undefined)).toEqual(['AUD', 'CAD', 'EUR', 'USD']);
    expect(codes(code('JPY'))).toEqual(['AUD', 'CAD', 'EUR', 'USD']);
  });
  it('leaves the input alone', () => {
    codes(code('USD'));
    expect(rows[0]?.currency).toBe('USD');
  });
});
