import { describe, expect, it } from 'vitest';
import { compareCurrencyCodes, parseCurrencyCode } from '../..';

describe('compareCurrencyCodes', () => {
  const code = (t: string) => {
    const r = parseCurrencyCode(t);
    if (!r.ok) throw new Error('fixture');
    return r.value;
  };
  it('orders A to Z by code and is zero for equal codes', () => {
    expect(compareCurrencyCodes(code('EUR'), code('USD'))).toBe(-1);
    expect(compareCurrencyCodes(code('USD'), code('EUR'))).toBe(1);
    expect(compareCurrencyCodes(code('USD'), code('USD'))).toBe(0);
    expect(['USD', 'EUR', 'CAD'].map(code).sort(compareCurrencyCodes)).toEqual([
      'CAD',
      'EUR',
      'USD',
    ]);
  });
});

describe('currency codes', () => {
  it('are trimmed and stored upper case', () => {
    expect(parseCurrencyCode(' usd ')).toEqual({ ok: true, value: 'USD' });
    expect(parseCurrencyCode('a1')).toEqual({ ok: true, value: 'A1' });
  });

  it('need 2 to 10 letters or digits', () => {
    for (const bad of ['u', '', 'ABCDEFGHIJK', 'US-D', 'U D']) {
      expect(parseCurrencyCode(bad)).toEqual({ ok: false, error: 'invalid-currency-code' });
    }
    expect(parseCurrencyCode('ABCDEFGHIJ').ok).toBe(true);
  });
});
