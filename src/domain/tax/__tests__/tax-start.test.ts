import { describe, expect, it } from 'vitest';
import {
  parseTaxRateId,
  taxRateFromThousandths,
  taxStart,
  utcMillis,
  type TaxRateRecord,
  type TaxStartInput,
} from '../..';

const id = parseTaxRateId('hst');
const rate = taxRateFromThousandths(14_000);
if (!id.ok || !rate.ok) throw new Error('bad fixture');

const HST: TaxRateRecord = {
  id: id.value,
  name: 'Nova Scotia HST',
  label: 'HST',
  rate: rate.value,
  isDefault: true,
  isArchived: false,
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
};

const input = (over: Partial<TaxStartInput> = {}): TaxStartInput => ({
  bookKind: 'business',
  taxEnabled: true,
  defaultRate: HST,
  origin: 'plain',
  ...over,
});

describe('taxStart', () => {
  it('gives the default rate snapshot on a plain Entry, Tax on, in a Business Book', () => {
    expect(taxStart(input())).toEqual({
      kind: 'rate',
      rate: { rateId: 'hst', label: 'HST', rate: rate.value },
    });
  });

  it.each([
    ['Home (personal)', { bookKind: 'personal' }],
    ['an unknown Book kind', { bookKind: 'unknown' }],
    ['a missing Book', { bookKind: null }],
    ['Tax off', { taxEnabled: false }],
    ['no default rate', { defaultRate: null }],
    ['a prefilled Entry', { origin: 'prefilled' }],
  ] as const)('gives No tax for %s', (_name, over) => {
    expect(taxStart(input(over))).toEqual({ kind: 'none' });
  });
});
