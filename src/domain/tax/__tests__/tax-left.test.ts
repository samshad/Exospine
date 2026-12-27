import { describe, expect, it } from 'vitest';

import { amountLeftToRecord, settlementDirections, taxLeft } from '../tax-left';

describe('taxLeft', () => {
  it.each([
    [12000, 0, 12000],
    [12000, 10000, 2000],
    [12000, 13000, -1000],
    [-12000, 0, -12000],
    [-12000, -13000, 1000],
    [0, 12000, -12000],
  ])('a net of %i less %i paid leaves %i', (net, paid, left) => {
    expect(taxLeft(net, paid)).toBe(left);
  });

  it('is too large when either side is, or the difference', () => {
    expect(taxLeft('too-large', 1)).toBe('too-large');
    expect(taxLeft(1, 'too-large')).toBe('too-large');
    expect(taxLeft(Number.MAX_SAFE_INTEGER, -1)).toBe('too-large');
  });
});

describe('settlementDirections', () => {
  it.each([
    ['owed', 12000, 0, ['outflow']],
    ['to get back', -12000, 0, ['inflow']],
    ['nothing', 0, 0, []],
    ['owed and fully paid', 12000, 12000, ['outflow']],
    ['overpaid', 12000, 13000, ['outflow', 'inflow']],
    ['got back more', -12000, -13000, ['outflow', 'inflow']],
    ['net zero after a payment', 0, 12000, ['inflow']],
    ['net zero after a refund', 0, -12000, ['outflow']],
    ['unknown net', 'too-large', 0, []],
  ] as const)('%s', (_case, net, paid, directions) => {
    expect(settlementDirections(net, paid)).toEqual(directions);
  });
});

describe('amountLeftToRecord', () => {
  it('gives what is left in the direction asked, else null', () => {
    expect(amountLeftToRecord(12000, 10000, 'outflow')).toBe(2000);
    expect(amountLeftToRecord(12000, 10000, 'inflow')).toBeNull();
    expect(amountLeftToRecord(12000, 13000, 'inflow')).toBe(1000);
    expect(amountLeftToRecord(12000, 12000, 'outflow')).toBeNull();
    expect(amountLeftToRecord('too-large', 0, 'outflow')).toBeNull();
  });
});
