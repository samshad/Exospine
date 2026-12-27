import { describe, expect, it } from 'vitest';
import {
  archivedTaxRates,
  defaultTaxRate,
  liveTaxRates,
  parseTaxRateId,
  restoresAsDefault,
  taxRateFromThousandths,
  utcMillis,
  type TaxRateRecord,
} from '../..';

const record = (id: string, over: Partial<TaxRateRecord> = {}): TaxRateRecord => {
  const parsed = parseTaxRateId(id);
  const rate = taxRateFromThousandths(14_000);
  if (!parsed.ok || !rate.ok) throw new Error('bad fixture');
  return {
    id: parsed.value,
    name: id,
    label: 'HST',
    rate: rate.value,
    isDefault: false,
    isArchived: false,
    sortOrder: 0,
    createdAt: utcMillis(1),
    updatedAt: utcMillis(1),
    ...over,
  };
};

describe('defaultTaxRate', () => {
  it('is null when no live rate is the default', () => {
    expect(defaultTaxRate([record('a'), record('b')])).toBeNull();
    expect(defaultTaxRate([])).toBeNull();
  });

  it('is the live rate marked default', () => {
    const b = record('b', { isDefault: true });
    expect(defaultTaxRate([record('a'), b])).toBe(b);
  });

  it('ignores an archived default', () => {
    expect(defaultTaxRate([record('a', { isDefault: true, isArchived: true })])).toBeNull();
  });

  it('with two defaults, the newer updatedAt wins', () => {
    const older = record('z', { isDefault: true, updatedAt: utcMillis(5) });
    const newer = record('a', { isDefault: true, updatedAt: utcMillis(9) });
    expect(defaultTaxRate([newer, older])).toBe(newer);
    expect(defaultTaxRate([older, newer])).toBe(newer);
  });

  it('with two defaults and an equal stamp, the greater id wins', () => {
    const a = record('a', { isDefault: true, updatedAt: utcMillis(5) });
    const b = record('b', { isDefault: true, updatedAt: utcMillis(5) });
    expect(defaultTaxRate([a, b])).toBe(b);
    expect(defaultTaxRate([b, a])).toBe(b);
  });
});

describe('liveTaxRates and archivedTaxRates', () => {
  const rates = [
    record('1', { name: 'Ontario HST' }),
    record('2', { name: 'gst' }),
    record('3', { name: 'Nova Scotia HST', isDefault: true }),
    record('4', { name: 'Zed', isArchived: true }),
    record('5', { name: 'Alpha', isArchived: true }),
  ];

  it('lists live rates default first, then A to Z by Name ignoring case', () => {
    expect(liveTaxRates(rates).map((r) => r.name)).toEqual([
      'Nova Scotia HST',
      'gst',
      'Ontario HST',
    ]);
  });

  it('puts only the winning default first when Sync left two', () => {
    const loser = record('6', { name: 'Aardvark', isDefault: true, updatedAt: utcMillis(0) });
    expect(liveTaxRates([...rates, loser]).map((r) => r.name)).toEqual([
      'Nova Scotia HST',
      'Aardvark',
      'gst',
      'Ontario HST',
    ]);
  });

  it('lists archived rates A to Z', () => {
    expect(archivedTaxRates(rates).map((r) => r.name)).toEqual(['Alpha', 'Zed']);
  });
});

describe('restoresAsDefault', () => {
  it('is true for a live default while no live rate is default', () => {
    const rate = record('a', { isDefault: true });
    expect(restoresAsDefault(rate, [record('b')])).toBe(true);
  });

  it('is false when another live rate is already the default', () => {
    const rate = record('a', { isDefault: true });
    expect(restoresAsDefault(rate, [record('b', { isDefault: true })])).toBe(false);
  });

  it('is false for a rate that is not default or is archived', () => {
    expect(restoresAsDefault(record('a'), [])).toBe(false);
    expect(restoresAsDefault(record('a', { isDefault: true, isArchived: true }), [])).toBe(false);
  });
});
