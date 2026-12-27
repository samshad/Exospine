import { describe, expect, it } from 'vitest';
import {
  createCurrencyRegistry,
  currencyLookup,
  ISO_REGISTRY,
  registryWithFallback,
  parseCurrencyCode,
  type CurrencyCode,
  type CurrencyRegistry,
} from '../..';

const code = (t: string): CurrencyCode => {
  const r = parseCurrencyCode(t);
  if (!r.ok) throw new Error(t);
  return r.value;
};
const registry = (custom: Parameters<typeof createCurrencyRegistry>[0] = []): CurrencyRegistry => {
  const r = createCurrencyRegistry(custom);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
const exponentOf = (reg: CurrencyRegistry, c: string): number | undefined => {
  const f = reg.find(code(c));
  return f.ok ? f.value.exponent : undefined;
};

describe('ISO currency table', () => {
  const reg = registry();

  it('has the right exponents by name', () => {
    expect(exponentOf(reg, 'JPY')).toBe(0);
    expect(exponentOf(reg, 'USD')).toBe(2);
    expect(exponentOf(reg, 'KWD')).toBe(3);
  });

  it('follows ISO 4217 rather than Intl display digits', () => {
    const expected: Record<string, number> = {
      BHD: 3,
      IQD: 3,
      JOD: 3,
      LYD: 3,
      OMR: 3,
      TND: 3,
      CLF: 4,
      UYW: 4,
      ISK: 0,
      UGX: 0,
      UYI: 0,
      CLP: 0,
      KRW: 0,
      VND: 0,
      XAF: 0,
      XOF: 0,
      XPF: 0,
      PYG: 0,
      RWF: 0,
      BIF: 0,
      DJF: 0,
      GNF: 0,
      KMF: 0,
      VUV: 0,
      HUF: 2,
      IDR: 2,
      EUR: 2,
      BDT: 2,
      CAD: 2,
      GBP: 2,
      INR: 2,
      MRU: 2,
      MGA: 2,
    };
    for (const [c, e] of Object.entries(expected)) expect([c, exponentOf(reg, c)]).toEqual([c, e]);
  });

  it('lists ISO codes first, sorted A to Z, with no duplicates', () => {
    const codes = reg.all().map((i) => i.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toEqual([...codes].sort());
    expect(codes.length).toBeGreaterThan(150);
    expect(reg.all().every((i) => !i.isCustom)).toBe(true);
  });

  it('refuses a code in neither set', () => {
    expect(reg.find(code('ZZZ'))).toEqual({ ok: false, error: 'unknown-currency' });
  });

  it('searches by code or name, case-insensitive', () => {
    expect(reg.search('yen').map((i) => i.code)).toEqual(['JPY']);
    expect(reg.search('kwd').map((i) => i.code)).toEqual(['KWD']);
    expect(reg.search('')).toEqual(reg.all());
  });

  it('ISO_REGISTRY holds every built-in currency and no Custom one', () => {
    expect(ISO_REGISTRY.all()).toEqual(registry().all());
    expect(ISO_REGISTRY.all().some((c) => c.isCustom)).toBe(false);
    expect(ISO_REGISTRY.find('USD' as CurrencyCode).ok).toBe(true);
  });
});

describe('Custom Currencies', () => {
  const gold = { code: 'gld', name: 'Gold Coin', symbol: 'G', exponent: 8 };

  it('are found upper case and listed after ISO currencies', () => {
    const reg = registry([gold]);
    const found = reg.find(code('GLD'));
    expect(found).toEqual({
      ok: true,
      value: { code: 'GLD', name: 'Gold Coin', symbol: 'G', exponent: 8, isCustom: true },
    });
    expect(reg.all().at(-1)?.code).toBe('GLD');
    expect(reg.search('gold coin').map((i) => i.code)).toEqual(['GLD']);
  });

  it('need a code of 2 to 10 letters or digits and exponent 0 to 8', () => {
    expect(createCurrencyRegistry([{ ...gold, code: 'G' }])).toEqual({
      ok: false,
      error: 'invalid-currency-code',
    });
    expect(createCurrencyRegistry([{ ...gold, exponent: 9 }])).toEqual({
      ok: false,
      error: 'invalid-exponent',
    });
    expect(createCurrencyRegistry([{ ...gold, exponent: -1 }]).ok).toBe(false);
    expect(createCurrencyRegistry([{ ...gold, exponent: 1.5 }]).ok).toBe(false);
    expect(createCurrencyRegistry([{ ...gold, code: 'AB', exponent: 0 }]).ok).toBe(true);
  });

  it('refuse duplicates of ISO or other custom codes', () => {
    expect(createCurrencyRegistry([{ ...gold, code: 'usd' }])).toEqual({
      ok: false,
      error: 'duplicate-code',
    });
    expect(createCurrencyRegistry([gold, { ...gold, code: 'GLD' }])).toEqual({
      ok: false,
      error: 'duplicate-code',
    });
  });
});

describe('registryWithFallback and currencyLookup', () => {
  const gold = { code: 'GLD', name: 'Gold coin', symbol: 'G', exponent: 3 };

  it('skips a custom row that is not valid', () => {
    const reg = registryWithFallback([{ ...gold, code: 'G' }]);
    expect(reg.find(code('USD')).ok).toBe(true);
    expect(reg.find(code('GLD')).ok).toBe(false);
  });

  it('reads a code the registry lacks with two decimals', () => {
    const info = currencyLookup(registryWithFallback([]))(code('ZZZZ'));
    expect(info).toMatchObject({ code: 'ZZZZ', exponent: 2, isCustom: false });
  });

  it('returns the custom info on a hit', () => {
    const info = currencyLookup(registryWithFallback([gold]))(code('GLD'));
    expect(info).toMatchObject({ code: 'GLD', exponent: 3, isCustom: true });
  });
});
