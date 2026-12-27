import { describe, expect, it } from 'vitest';
import {
  createCurrencyRegistry,
  currencyForRegion,
  REGION_CURRENCY,
  type CurrencyRegistry,
} from '../..';

const registry = (): CurrencyRegistry => {
  const r = createCurrencyRegistry();
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe('currencyForRegion', () => {
  it('maps regions to currencies', () => {
    expect(currencyForRegion('BD')).toBe('BDT');
    expect(currencyForRegion('CA')).toBe('CAD');
    expect(currencyForRegion('jp')).toBe('JPY');
    expect(currencyForRegion('BQ')).toBe('USD');
    expect(currencyForRegion('EH')).toBe('MAD');
    expect(currencyForRegion('XX')).toBeUndefined();
  });

  it('only maps to currencies in the ISO table', () => {
    const reg = registry();
    for (const c of REGION_CURRENCY.values()) expect([c, reg.find(c).ok]).toEqual([c, true]);
  });
});
