import { describe, expect, it } from 'vitest';
import {
  addMoney,
  addTotals,
  compareMoney,
  MAX_MINOR_UNITS,
  minorUnits,
  money,
  parseCurrencyCode,
  sameCurrency,
  subtractMoney,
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
const CAD = code('CAD');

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

describe('arithmetic never mixes currencies', () => {
  function unwrapMoney(n: number, c: CurrencyCode) {
    const r = money(n, c);
    if (!r.ok) throw new Error('bad money');
    return r.value;
  }

  it('adds same-currency amounts', () => {
    expect(addMoney(unwrapMoney(100, USD), unwrapMoney(250, USD))).toEqual({
      ok: true,
      value: { amount: 350, currency: 'USD' },
    });
  });

  it('refuses different currencies and overflow', () => {
    expect(addMoney(unwrapMoney(1, USD), unwrapMoney(1, CAD))).toEqual({
      ok: false,
      error: 'currency-mismatch',
    });
    expect(addMoney(unwrapMoney(MAX_MINOR_UNITS, USD), unwrapMoney(1, USD))).toEqual({
      ok: false,
      error: 'too-large',
    });
    expect(sameCurrency(unwrapMoney(1, USD), unwrapMoney(2, USD))).toBe(true);
    expect(sameCurrency(unwrapMoney(1, USD), unwrapMoney(1, CAD))).toBe(false);
  });

  it('signs by direction and adds totals per currency', () => {
    const inflow = signedAmount(unwrapMoney(500, USD), 'inflow');
    const outflow = signedAmount(unwrapMoney(800, USD), 'outflow');
    expect(inflow).toEqual({ amount: 500, currency: 'USD' });
    expect(outflow).toEqual({ amount: -800, currency: 'USD' });
    expect(addTotals(inflow, outflow)).toEqual({
      ok: true,
      value: { amount: -300, currency: 'USD' },
    });
    expect(addTotals(inflow, { amount: 1, currency: CAD })).toEqual({
      ok: false,
      error: 'currency-mismatch',
    });
    expect(signedAmount(unwrapMoney(0, USD), 'outflow').amount).toBe(0);
    expect(Object.is(signedAmount(unwrapMoney(0, USD), 'outflow').amount, 0)).toBe(true);
  });

  it('gives too large instead of an error when totals overflow', () => {
    expect(
      addTotals({ amount: MAX_MINOR_UNITS, currency: USD }, { amount: 1, currency: USD }),
    ).toEqual({ ok: true, value: { amount: 'too-large', currency: 'USD' } });
    expect(
      addTotals({ amount: 'too-large', currency: USD }, { amount: -1, currency: USD }),
    ).toEqual({ ok: true, value: { amount: 'too-large', currency: 'USD' } });
  });

  it('adds at the largest amount without rounding', () => {
    const half = Math.floor(MAX_MINOR_UNITS / 2);
    expect(addMoney(unwrapMoney(half, USD), unwrapMoney(half + 1, USD))).toEqual({
      ok: true,
      value: { amount: MAX_MINOR_UNITS, currency: 'USD' },
    });
  });

  it('subtracts, refusing a result below zero and mixed currencies', () => {
    expect(subtractMoney(unwrapMoney(500, USD), unwrapMoney(200, USD))).toEqual({
      ok: true,
      value: { amount: 300, currency: 'USD' },
    });
    expect(subtractMoney(unwrapMoney(200, USD), unwrapMoney(200, USD))).toEqual({
      ok: true,
      value: { amount: 0, currency: 'USD' },
    });
    expect(subtractMoney(unwrapMoney(200, USD), unwrapMoney(201, USD))).toEqual({
      ok: false,
      error: 'negative',
    });
    expect(subtractMoney(unwrapMoney(5, USD), unwrapMoney(1, CAD))).toEqual({
      ok: false,
      error: 'currency-mismatch',
    });
  });

  it('compares amounts of one currency and refuses mixed currencies', () => {
    expect(compareMoney(unwrapMoney(1, USD), unwrapMoney(2, USD))).toEqual({ ok: true, value: -1 });
    expect(compareMoney(unwrapMoney(2, USD), unwrapMoney(2, USD))).toEqual({ ok: true, value: 0 });
    expect(compareMoney(unwrapMoney(3, USD), unwrapMoney(2, USD))).toEqual({ ok: true, value: 1 });
    expect(compareMoney(unwrapMoney(1, USD), unwrapMoney(1, CAD))).toEqual({
      ok: false,
      error: 'currency-mismatch',
    });
  });
});
