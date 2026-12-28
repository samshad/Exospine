import { describe, expect, it } from 'vitest';

import { openingTaxPeriod, type Book, type TaxBookPick, type TaxFiling } from '../..';
import { book } from '../../recently-deleted/__tests__/fixtures';
import { filing } from './tax-filing-fixture';
import { date, home, old, shop, studio } from './tax-period-fixtures';

/** #791, plan 6.1: with no filing the report opens on a year. Every date is written out. */
type Taxed = readonly (readonly [Book, string])[];

const open = (
  today: string,
  taxed: Taxed,
  {
    filings = [],
    pick = 'all',
    books = [home, shop, studio],
  }: { filings?: readonly TaxFiling[]; pick?: TaxBookPick; books?: readonly Book[] } = {},
) => {
  const opened = openingTaxPeriod({
    filings,
    taxed: taxed.map(([of, month]) => ({ bookId: of.id, month: date(`${month}-01`) })),
    pick,
    books,
    today: date(today),
  });
  const { from, to } = opened.period;
  return {
    period: [from, to],
    bookId: opened.bookId,
    filed: opened.filed,
    differs: opened.differs,
  };
};

const Y2025 = ['2025-01-01', '2025-12-31'];
const Y2026 = ['2026-01-01', '2026-12-31'];
const unfiled = (period: string[], of: Book | null) => ({
  period,
  bookId: of?.id ?? null,
  filed: false,
});

const shopBy = (id: string, from: string, to: string, over: Partial<TaxFiling> = {}) =>
  filing(id, from, to, { bookId: shop.id, ...over });
const Q1 = shopBy('q1', '2026-01-01', '2026-03-31');
const Q2 = shopBy('q2', '2026-04-01', '2026-06-30');
const Q3 = shopBy('q3', '2026-07-01', '2026-09-30');

describe('openingTaxPeriod with no filing (#791)', () => {
  const TODAY = '2026-10-10';

  it('1: opens on this year when the only tax is in it', () => {
    expect(open(TODAY, [[shop, '2026-08']])).toMatchObject(unfiled(Y2026, shop));
  });

  it('2: opens on last year when it has tax, though this year has too', () => {
    const taxed: Taxed = [
      [shop, '2025-11'],
      [shop, '2026-08'],
    ];
    expect(open(TODAY, taxed)).toMatchObject(unfiled(Y2025, shop));
  });

  it.each(['2026-12-31', '2027-01-01'])('3: opens on 2026 on %s', (today) => {
    expect(open(today, [[shop, '2026-08']])).toMatchObject(unfiled(Y2026, shop));
  });

  it('4: opens on this year with tax only two years ago', () => {
    expect(open(TODAY, [[shop, '2024-05']])).toMatchObject(unfiled(Y2026, shop));
  });

  it.each(['2025-01', '2025-12'])('5: counts %s as last year', (month) => {
    expect(open('2026-01-01', [[shop, month]])).toMatchObject(unfiled(Y2025, shop));
  });

  it('6: opens on this year with no Book when there is no tax', () => {
    expect(open(TODAY, [])).toMatchObject(unfiled(Y2026, null));
  });

  it('7: opens on this year with no Book for Home', () => {
    expect(open(TODAY, [[shop, '2025-08']], { pick: 'home' })).toMatchObject(unfiled(Y2026, null));
  });

  it('8: looks at the picked Book only', () => {
    const taxed: Taxed = [[studio, '2025-08']];
    expect(open(TODAY, taxed, { pick: shop.id })).toMatchObject(unfiled(Y2026, null));
    expect(open(TODAY, taxed, { pick: studio.id })).toMatchObject(unfiled(Y2025, studio));
  });

  it('9: looks past an archived Book unless every business Book is archived', () => {
    const taxed: Taxed = [[old, '2025-08']];
    expect(open(TODAY, taxed, { books: [home, shop, old] })).toMatchObject(unfiled(Y2026, null));
    expect(open(TODAY, taxed, { books: [home, old] })).toMatchObject(unfiled(Y2025, old));
  });

  it('10: opens on this year beside only a labelled filing', () => {
    const filings = [shopBy('gst', '2026-04-01', '2026-06-30', { taxLabel: 'GST' })];
    const opened = open(TODAY, [[shop, '2026-08']], { filings });
    expect(opened).toMatchObject(unfiled(Y2026, shop));
  });

  it.each([
    ['Q2', Q2, ['2026-07-01', '2026-09-30']],
    ['August', shopBy('aug', '2026-08-01', '2026-08-31'), ['2026-09-01', '2026-09-30']],
    ['2025', shopBy('y', '2025-01-01', '2025-12-31'), Y2026],
  ])('11: follows a filing of %s', (_name, filed, next) => {
    const opened = open(TODAY, [[shop, '2026-08']], { filings: [filed] });
    expect(opened).toMatchObject(unfiled(next, shop));
  });

  it('12: opens on the quarter holding today after custom dates', () => {
    const filings = [shopBy('custom', '2026-01-05', '2026-03-20')];
    const opened = open(TODAY, [[shop, '2026-08']], { filings });
    expect(opened).toMatchObject(unfiled(['2026-10-01', '2026-12-31'], shop));
  });
});

describe('openingTaxPeriod with a filed Book beside a never-filed one (#791)', () => {
  const TODAY = '2026-10-10';
  const taxed: Taxed = [
    [shop, '2026-01'],
    [studio, '2026-02'],
  ];
  const filings = [Q1, Q2, Q3];
  const first = book('studio', { name: 'Studio', sortOrder: 0 });

  it('13: names the filed Book when it comes first, and the year for the other alone', () => {
    const books = [home, shop, studio];
    const opened = open(TODAY, taxed, { filings, books });
    expect(opened).toEqual({ ...unfiled(['2026-10-01', '2026-12-31'], shop), differs: true });
    const picked = open(TODAY, taxed, { filings, books, pick: studio.id });
    expect(picked).toMatchObject(unfiled(Y2026, studio));
  });

  it('14: names the never-filed Book when it comes first', () => {
    const opened = open(TODAY, taxed, { filings, books: [home, first, shop] });
    expect(opened).toEqual({ ...unfiled(Y2026, first), differs: true });
  });

  it('15: names the period that ends first', () => {
    const opened = open(TODAY, taxed, { filings: [Q1], books: [home, first, shop] });
    expect(opened).toEqual({ ...unfiled(['2026-04-01', '2026-06-30'], shop), differs: true });
  });
});
