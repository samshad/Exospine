import { describe, expect, it } from 'vitest';
import {
  buildCurrencyRegistry,
  formatMoneyDisplay,
  parseCurrencyCode,
  validateCustomCurrency,
  type CurrencyCode,
  type CustomCurrency,
} from '../..';

const code = (text: string): CurrencyCode => {
  const res = parseCurrencyCode(text);
  if (!res.ok) throw new Error(text);
  return res.value;
};

describe('validateCustomCurrency', () => {
  const base: CustomCurrency = {
    code: 'gld',
    name: 'Gold Coin',
    symbol: 'G',
    exponent: 8,
  };

  it('normalizes valid code, trims name and symbol, and allows exponent 0..8', () => {
    expect(validateCustomCurrency(base)).toEqual({
      ok: true,
      value: { code: 'GLD', name: 'Gold Coin', symbol: 'G', exponent: 8 },
    });
    expect(
      validateCustomCurrency({ code: ' ab12 ', name: ' Token ', symbol: ' ', exponent: 0 }),
    ).toEqual({
      ok: true,
      value: { code: 'AB12', name: 'Token', symbol: '', exponent: 0 },
    });
  });

  it('rejects codes not matching ^[A-Z0-9]{2,10}$', () => {
    for (const bad of ['', 'A', 'ABCDEFGHIJK', 'AB-1', 'AB 1', '€$']) {
      expect(validateCustomCurrency({ ...base, code: bad })).toEqual({
        ok: false,
        error: 'invalid-currency-code',
      });
    }
  });

  it('rejects exponents outside integer 0..8', () => {
    for (const exponent of [-1, 9, 1.5, Number.NaN]) {
      expect(validateCustomCurrency({ ...base, exponent })).toEqual({
        ok: false,
        error: 'invalid-exponent',
      });
    }
  });

  it('rejects duplicates against ISO or existing custom currencies', () => {
    expect(validateCustomCurrency({ ...base, code: 'usd' })).toEqual({
      ok: false,
      error: 'duplicate-code',
    });
    expect(validateCustomCurrency({ ...base, code: 'GLD' }, [base])).toEqual({
      ok: false,
      error: 'duplicate-code',
    });
  });
});

describe('buildCurrencyRegistry', () => {
  it('merges ISO and custom currencies with custom symbol preserved', () => {
    const res = buildCurrencyRegistry([
      { code: 'pts', name: 'Reward Points', symbol: '★', exponent: 0 },
      { code: 'gld', name: 'Gold Coin', symbol: '', exponent: 4 },
    ]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const pts = res.value.find(code('PTS'));
    expect(pts).toEqual({
      ok: true,
      value: { code: 'PTS', name: 'Reward Points', symbol: '★', exponent: 0, isCustom: true },
    });
    if (pts.ok) {
      expect(formatMoneyDisplay(500, pts.value)).toBe('★500 PTS');
    }

    const gld = res.value.find(code('GLD'));
    expect(gld).toEqual({
      ok: true,
      value: { code: 'GLD', name: 'Gold Coin', exponent: 4, isCustom: true },
    });
    if (gld.ok) {
      expect(formatMoneyDisplay(12345, gld.value)).toBe('1.2345 GLD');
    }

    const cad = res.value.find(code('CAD'));
    expect(cad.ok).toBe(true);
    expect(
      res.value
        .all()
        .slice(-2)
        .map((c) => c.code),
    ).toEqual(['GLD', 'PTS']);
  });
});
