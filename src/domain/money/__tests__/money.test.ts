import { describe, expect, it } from 'vitest';
import {
  MAX_MINOR_UNITS,
  minorUnits,
  money,
  parseCurrencyCode,
  wholeUnitsToMinor,
  signedAmount,
  type CurrencyCode,
} from '../..';

const code = (text: string): CurrencyCode => {
  const r = parseCurrencyCode(text);
  if (!r.ok) throw new Error(`bad code ${text}`);
  return r.value;
};
const USD = code('usd');

describe('wholeUnitsToMinor', () => {
  it('scales by the currency exponent', () => {
    expect(wholeUnitsToMinor(10, 2)).toBe(1000);
    expect(wholeUnitsToMinor(50, 0)).toBe(50);
    expect(wholeUnitsToMinor(100, 3)).toBe(100000);
  });
});

describe('minorUnits and money', () => {
  it('accepts 0 and 2^53 - 1', () => {
    expect(minorUnits(0)).toEqual({ ok: true, value: 0 });
    expect(minorUnits(9007199254740991)).toEqual({ ok: true, value: 9007199254740991 });
    expect(MAX_MINOR_UNITS).toBe(9007199254740991);
  });

  it('refuses too large, negative and fractional amounts with a reason', () => {
    expect(minorUnits(9007199254740992)).toEqual({ ok: false, error: 'too-large' });
    expect(minorUnits(-1)).toEqual({ ok: false, error: 'negative' });
    expect(minorUnits(1.5)).toEqual({ ok: false, error: 'not-whole' });
    expect(minorUnits(Number.NaN)).toEqual({ ok: false, error: 'not-whole' });
  });

  it('builds money with the upper-case currency', () => {
    expect(money(1234, USD)).toEqual({ ok: true, value: { amount: 1234, currency: 'USD' } });
    expect(money(-5, USD)).toEqual({ ok: false, error: 'negative' });
  });
});

describe('signedAmount', () => {
  function unwrapMoney(n: number, c: CurrencyCode) {
    const r = money(n, c);
    if (!r.ok) throw new Error('bad money');
    return r.value;
  }

  it('signs by direction, and a zero outflow is not minus zero', () => {
    const inflow = signedAmount(unwrapMoney(500, USD), 'inflow');
    const outflow = signedAmount(unwrapMoney(800, USD), 'outflow');
    expect(inflow).toEqual({ amount: 500, currency: 'USD' });
    expect(outflow).toEqual({ amount: -800, currency: 'USD' });
    expect(signedAmount(unwrapMoney(0, USD), 'outflow').amount).toBe(0);
    expect(Object.is(signedAmount(unwrapMoney(0, USD), 'outflow').amount, 0)).toBe(true);
  });
});
