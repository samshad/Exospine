import { describe, expect, it } from 'vitest';
import {
  createCurrencyRegistry,
  currencyInfoFor,
  formatAmount,
  isAmountSyntax,
  parseAmount,
  parseCurrencyCode,
  type CurrencyInfo,
} from '../..';

const reg = (() => {
  const r = createCurrencyRegistry();
  if (!r.ok) throw new Error(r.error);
  return r.value;
})();
const cur = (t: string): CurrencyInfo => {
  const c = parseCurrencyCode(t);
  const f = c.ok ? reg.find(c.value) : undefined;
  if (!f?.ok) throw new Error(t);
  return f.value;
};
const USD = cur('USD');
const JPY = cur('JPY');
const KWD = cur('KWD');

describe('parseAmount', () => {
  it('turns typed text into Minor Units', () => {
    expect(parseAmount('12.34', USD)).toEqual({ ok: true, value: 1234 });
    expect(parseAmount('1500', JPY)).toEqual({ ok: true, value: 1500 });
    expect(parseAmount('1.250', KWD)).toEqual({ ok: true, value: 1250 });
    expect(parseAmount('12', USD)).toEqual({ ok: true, value: 1200 });
    expect(parseAmount('12.5', USD)).toEqual({ ok: true, value: 1250 });
    expect(parseAmount('.5', USD)).toEqual({ ok: true, value: 50 });
  });

  it('ignores thousands marks and surrounding spaces', () => {
    expect(parseAmount(' 1,234.56 ', USD)).toEqual({ ok: true, value: 123456 });
  });

  it('honours custom marks', () => {
    const eu = { decimal: ',', thousands: '.' };
    expect(parseAmount('1.234,56', USD, eu)).toEqual({ ok: true, value: 123456 });
  });

  it('refuses extra decimals instead of rounding', () => {
    expect(parseAmount('1500.50', JPY)).toEqual({ ok: false, error: 'too-many-decimals' });
    expect(parseAmount('12.345', USD)).toEqual({ ok: false, error: 'too-many-decimals' });
  });

  it('refuses empty, signed, garbled and oversized text', () => {
    expect(parseAmount('  ', USD)).toEqual({ ok: false, error: 'empty' });
    expect(parseAmount('-5', USD)).toEqual({ ok: false, error: 'negative' });
    expect(parseAmount('\u22125', USD)).toEqual({ ok: false, error: 'negative' });
    for (const bad of ['abc', '1.2.3', '+5', '.', '1e3', '12 34']) {
      expect(parseAmount(bad, USD)).toEqual({ ok: false, error: 'not-a-number' });
    }
    expect(parseAmount('90071992547409.91', USD)).toEqual({ ok: true, value: 9007199254740991 });
    expect(parseAmount('90071992547409.92', USD)).toEqual({ ok: false, error: 'too-large' });
  });
});

describe('formatAmount', () => {
  it('always shows exactly the currency decimals', () => {
    expect(formatAmount(1500, JPY)).toBe('1500');
    expect(formatAmount(1230, USD)).toBe('12.30');
    expect(formatAmount(1250, KWD)).toBe('1.250');
    expect(formatAmount(5, USD)).toBe('0.05');
    expect(formatAmount(0, KWD)).toBe('0.000');
  });

  it('handles signed totals, custom marks and the largest amount', () => {
    expect(formatAmount(-1230, USD)).toBe('-12.30');
    expect(formatAmount(1234, USD, { decimal: ',', thousands: '.' })).toBe('12,34');
    expect(formatAmount(9007199254740991, USD)).toBe('90071992547409.91');
  });

  it('round-trips with parseAmount', () => {
    for (const n of [0, 1, 99, 100, 123456, 9007199254740991]) {
      expect(parseAmount(formatAmount(n, USD), USD)).toEqual({ ok: true, value: n });
    }
  });
});

describe('isAmountSyntax', () => {
  it('accepts plain amounts some currency can read', () => {
    for (const t of ['12', '12.50', ' 1,200.5 ', '.5', '0.001', '9007199254740991']) {
      expect(isAmountSyntax(t)).toBe(true);
    }
  });
  it('rejects blank, signed, stray or too large text', () => {
    for (const t of ['', '  ', '-5', '$5', '1.2.3', '1a', '.', '99999999999999999']) {
      expect(isAmountSyntax(t)).toBe(false);
    }
  });
  it('agrees with parseAmount: a large amount it accepts fits a whole-unit currency', () => {
    expect(isAmountSyntax('99999999999999999')).toBe(false);
    expect(parseAmount('99999999999999999', cur('JPY')).ok).toBe(false);
    expect(isAmountSyntax('9007199254740991')).toBe(true);
    expect(parseAmount('9007199254740991', cur('JPY')).ok).toBe(true);
  });
});

describe('currencyInfoFor', () => {
  it('gives a built-in currency its own decimals', () => {
    expect(currencyInfoFor(cur('JPY').code).exponent).toBe(0);
    expect(currencyInfoFor(cur('BHD').code).name).toBe(cur('BHD').name);
  });
  it('reads an unknown code with two decimals', () => {
    const code = parseCurrencyCode('ZZZ');
    if (!code.ok) throw new Error('setup');
    expect(currencyInfoFor(code.value)).toEqual({
      code: code.value,
      name: 'ZZZ',
      exponent: 2,
      isCustom: false,
    });
  });
});
