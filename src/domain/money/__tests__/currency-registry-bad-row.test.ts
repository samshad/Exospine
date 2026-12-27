import { describe, expect, it } from 'vitest';

import { type CurrencyCode, currencyLookup, registryWithFallback } from '../..';

const GLD = { code: 'GLD', name: 'Gold', symbol: 'G', exponent: 8 };
/** Stands for a code the person made before a later app version built it in with 2 decimals. */
const OWN_USD = { code: 'USD', name: 'My points', symbol: 'P', exponent: 0 };

describe('one Custom Currency that clashes (#691)', () => {
  it('leaves the decimals of the others alone', () => {
    const info = currencyLookup(registryWithFallback([GLD, OWN_USD]))('GLD' as CurrencyCode);
    expect(info.exponent).toBe(8);
  });

  it('keeps its own stored decimals, name and symbol, and is listed once', () => {
    const registry = registryWithFallback([GLD, OWN_USD]);
    const own = { code: 'USD', name: 'My points', symbol: 'P', exponent: 0, isCustom: true };
    expect(currencyLookup(registry)('USD' as CurrencyCode)).toEqual(own);
    expect(registry.all().filter((c) => c.code === 'USD')).toEqual([own]);
    expect(registry.search('usd').filter((c) => c.code === 'USD')).toEqual([own]);
    expect(registry.search('US Dollar').map((c) => c.code)).not.toContain('USD');
  });
});

describe('one Custom Currency that is bad (#691)', () => {
  it.each([
    ['code', { ...GLD, code: 'P!' }],
    ['exponent', { ...GLD, code: 'PTS', exponent: 9 }],
  ])('with a bad %s is left out alone', (_part, bad) => {
    const registry = registryWithFallback([bad, GLD]);
    expect(registry.all().filter((c) => c.isCustom)).toMatchObject([{ code: 'GLD', exponent: 8 }]);
  });

  it('shares a code with an earlier row, which wins', () => {
    const registry = registryWithFallback([GLD, { ...GLD, code: 'gld', exponent: 0 }]);
    expect(registry.all().filter((c) => c.code === 'GLD')).toMatchObject([{ exponent: 8 }]);
  });
});
