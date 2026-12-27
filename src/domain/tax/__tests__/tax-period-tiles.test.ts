import { describe, expect, it } from 'vitest';

import {
  HOME_BOOK_ID,
  MAX_MINOR_UNITS,
  quarterNet,
  quarterOf,
  taxPeriodTiles,
  taxYearRange,
  TOO_LARGE,
  type TaxBookPick,
  type TaxTotalsGroup,
} from '../..';
import { EUR, USD } from '../../__tests__/standard-entry-fixtures';
import { filing } from './tax-filing-fixture';
import { bookId, BOOKS, date, g, income, odd, old, shop, studio } from './tax-period-fixtures';

const Q3 = quarterOf(date('2026-07-01'));
const net = (groups: readonly TaxTotalsGroup[], pick: TaxBookPick = 'all') =>
  quarterNet(groups, Q3, pick, BOOKS);

describe('taxPeriodTiles', () => {
  it('gives the four quarters, twelve months and the year', () => {
    const tiles = taxPeriodTiles(2026);
    expect(tiles.quarters.map((q) => [q.kind, q.from, q.to])).toEqual([
      ['quarter', '2026-01-01', '2026-03-31'],
      ['quarter', '2026-04-01', '2026-06-30'],
      ['quarter', '2026-07-01', '2026-09-30'],
      ['quarter', '2026-10-01', '2026-12-31'],
    ]);
    expect(tiles.months).toHaveLength(12);
    expect(tiles.months[1]).toEqual({ kind: 'month', from: '2026-02-01', to: '2026-02-28' });
    expect(tiles.months[11]).toEqual({ kind: 'month', from: '2026-12-01', to: '2026-12-31' });
    expect(tiles.year).toEqual({ kind: 'year', from: '2026-01-01', to: '2026-12-31' });
  });
});

describe('quarterNet', () => {
  it('gives the net of the quarter business tax only', () => {
    expect(
      net([
        g({ ...income, amount: 11_300, tax: 1_300 }),
        g({ amount: 565, tax: 65, month: date('2026-09-01') }),
        g({ amount: 565, tax: 65, month: date('2026-06-01') }),
        g({ amount: 565, tax: 65, month: date('2026-10-01') }),
        g({ bookId: HOME_BOOK_ID, amount: 1_130, tax: 130 }),
      ]),
    ).toEqual({ kind: 'net', currency: USD, net: 1_235 });
  });

  it('keeps the net beside a Home-only purchase in another currency', () => {
    const groups = [
      g({ ...income, amount: 11_300, tax: 1_300 }),
      g({ currency: EUR, bookId: HOME_BOOK_ID, amount: 1_130, tax: 130 }),
    ];
    expect(net(groups)).toEqual({ kind: 'net', currency: USD, net: 1_300 });
  });

  it('counts the currencies when the business tax holds several', () => {
    expect(net([g({ amount: 100 }), g({ currency: EUR, amount: 100 })])).toEqual({
      kind: 'currencies',
      count: 2,
    });
  });

  it('counts a currency with only untaxed sales beside taxed sales in another', () => {
    const groups = [
      g({ ...income, amount: 11_300, tax: 1_300 }),
      g({ ...income, currency: EUR, amount: 2_000 }),
    ];
    expect(net(groups)).toEqual({ kind: 'currencies', count: 2 });
  });

  it.each([
    ['untaxed business Entries', g({ ...income, amount: 100 })],
    ['a restored Loan Payment', g({ kind: 'loan-payment', amount: 100, tax: 13 })],
  ])('is a net of 0 for a quarter with only %s', (_name, group) => {
    expect(net([group])).toEqual({ kind: 'net', currency: USD, net: 0 });
  });

  it('is nothing with no business Entry, and for Home', () => {
    expect(net([])).toEqual({ kind: 'none' });
    expect(net([g({ bookId: HOME_BOOK_ID, amount: 100, tax: 13 })])).toEqual({ kind: 'none' });
    expect(net([g({ kind: 'loan-forgiveness', amount: 100 })])).toEqual({ kind: 'none' });
    const both = [g({ amount: 100, tax: 13 }), g({ bookId: HOME_BOOK_ID, amount: 100, tax: 13 })];
    expect(net(both, 'home')).toEqual({ kind: 'none' });
  });

  it('adds no tax for a restored Loan Payment', () => {
    expect(
      net([
        g({ ...income, amount: 11_300, tax: 1_300 }),
        g({ kind: 'loan-payment', amount: 1_130, tax: 130 }),
      ]),
    ).toEqual({ kind: 'net', currency: USD, net: 1_300 });
  });

  it('counts an archived business Book and leaves out one that is gone or of unknown kind', () => {
    const groups = [
      g({ bookId: old.id, amount: 565, tax: 65 }),
      g({ bookId: odd.id, currency: EUR, amount: 100, tax: 13 }),
      g({ bookId: bookId('gone'), currency: EUR, amount: 100, tax: 13 }),
    ];
    expect(net(groups)).toEqual({ kind: 'net', currency: USD, net: -65 });
    expect(net(groups, 'business')).toEqual({ kind: 'net', currency: USD, net: -65 });
  });

  it('is too large when a part is', () => {
    const big = g({ amount: 100, tax: MAX_MINOR_UNITS });
    expect(net([big, big])).toEqual({ kind: 'net', currency: USD, net: TOO_LARGE });
  });

  it('follows the picked Book', () => {
    const groups = [g({ amount: 100, tax: 13 }), g({ bookId: studio.id, amount: 100, tax: 5 })];
    expect(net(groups, shop.id)).toEqual({ kind: 'net', currency: USD, net: -13 });
    expect(net(groups, 'business')).toEqual({ kind: 'net', currency: USD, net: -18 });
  });
});

describe('taxYearRange', () => {
  it('runs from the first Posted year to this year', () => {
    expect(taxYearRange(date('2023-05-04'), [], date('2026-12-21'))).toEqual({
      from: 2023,
      to: 2026,
    });
  });

  it('is this year with nothing Posted, or only a later one', () => {
    expect(taxYearRange(null, [], date('2026-12-21'))).toEqual({ from: 2026, to: 2026 });
    expect(taxYearRange(date('2027-01-01'), [], date('2026-12-21'))).toEqual({
      from: 2026,
      to: 2026,
    });
  });

  const today = date('2026-12-21');
  const of = (from: string, to: string) => filing(from, from, to);

  it('starts at an older filing than the first Posted Entry', () => {
    const filings = [of('2024-01-01', '2024-03-31'), of('2022-10-01', '2022-12-31')];
    expect(taxYearRange(date('2023-05-04'), filings, today)).toEqual({ from: 2022, to: 2026 });
  });

  it('keeps the first Posted year with a newer filing, a later one too', () => {
    const filings = [of('2025-01-01', '2025-03-31'), of('2027-01-01', '2027-03-31')];
    expect(taxYearRange(date('2023-05-04'), filings, today)).toEqual({ from: 2023, to: 2026 });
  });

  it('starts at the earliest filing with no Entry at all', () => {
    const filings = [of('2024-01-01', '2024-03-31')];
    expect(taxYearRange(null, filings, today)).toEqual({ from: 2024, to: 2026 });
  });
});
