import { describe, expect, it } from 'vitest';

import {
  ALL_TIME,
  customPeriod,
  filingsInPeriod,
  periodOf,
  quarterOf,
  taxPeriodStatus,
  taxedUpTo,
  type Book,
  type BookId,
  type Period,
  type TaxBookPick,
  type TaxFiling,
  type TaxFilingId,
  utcMillis,
} from '../..';
import { filing } from './tax-filing-fixture';
import { book } from '../../recently-deleted/__tests__/fixtures';
import { date, home, old, shop, studio } from './tax-period-fixtures';

const BOOKS = [home, studio, shop, old];

const Q1 = quarterOf(date('2026-01-01'));

const shopFiling = (id: string, from: string, to: string, over: Partial<TaxFiling> = {}) =>
  filing(id, from, to, { bookId: shop.id, ...over });
const q1 = (over: Partial<TaxFiling> = {}) => filing('q1', '2026-01-01', '2026-03-31', over);
const january = filing('jan', '2026-01-01', '2026-01-31');

const status = (
  filings: readonly TaxFiling[],
  {
    pick = 'all',
    books = BOOKS,
    taxed = [shop.id],
    period = Q1,
  }: {
    pick?: TaxBookPick;
    books?: readonly Book[];
    taxed?: readonly BookId[];
    period?: Period;
  } = {},
) => taxPeriodStatus({ period, pick, books, filings, taxedBooks: taxed });

describe('taxPeriodStatus', () => {
  it('reads three filed months as a filed quarter', () => {
    const months = [
      filing('mar', '2026-03-01', '2026-03-31'),
      january,
      filing('feb', '2026-02-01', '2026-02-28'),
    ];
    expect(status(months)).toBe('filed');
  });

  it.each([
    [
      'a gap of one day between two filings',
      [filing('a', '2026-01-01', '2026-01-31'), filing('b', '2026-02-02', '2026-03-31')],
    ],
    ['a gap of one day at the start', [filing('a', '2026-01-02', '2026-03-31')]],
    ['a gap of one day at the end', [filing('a', '2026-01-01', '2026-03-30')]],
    ['January only', [january]],
  ])('is partly filed with %s', (_name, filings) => {
    expect(status(filings)).toBe('partly-filed');
  });

  it.each([
    [
      'filings that overlap',
      [filing('a', '2026-01-01', '2026-02-15'), filing('b', '2026-02-01', '2026-03-31')],
    ],
    [
      'a long filing with a short one inside it, then the rest',
      [
        filing('long', '2026-01-01', '2026-03-15'),
        filing('short', '2026-02-01', '2026-02-10'),
        filing('rest', '2026-03-16', '2026-03-31'),
      ],
    ],
    [
      'filings that touch end to end',
      [filing('a', '2026-01-01', '2026-02-09'), filing('b', '2026-02-10', '2026-03-31')],
    ],
    ['a filing that sticks out at both ends', [filing('a', '2025-12-01', '2026-04-30')]],
  ])('is filed with %s', (_name, filings) => {
    expect(status(filings)).toBe('filed');
  });

  it('is none with no filing that shares a day with the period', () => {
    expect(status([])).toBe('none');
    const around = [
      filing('before', '2025-10-01', '2025-12-31'),
      filing('after', '2026-04-01', '2026-06-30'),
    ];
    expect(status(around)).toBe('none');
  });

  describe('with the shop filed and the studio not', () => {
    const over = { taxed: [shop.id, studio.id] };
    const filings = [shopFiling('a', '2026-01-01', '2026-03-31')];

    it.each([
      ['all', 'partly-filed'],
      ['business', 'partly-filed'],
      [shop.id, 'filed'],
      [studio.id, 'none'],
    ] as const)('reads %s as %s', (pick, expected) => {
      expect(status(filings, { ...over, pick })).toBe(expected);
    });
  });

  it('leaves out a Book with no filing and no tax in the period', () => {
    expect(status([shopFiling('a', '2026-01-01', '2026-03-31')])).toBe('filed');
  });

  it('counts a Book with tax in the period and no filing', () => {
    const filings = [shopFiling('a', '2026-01-01', '2026-03-31')];
    expect(status(filings, { taxed: [studio.id] })).toBe('partly-filed');
  });

  it('counts a Book with a filing inside the period and no tax', () => {
    const filings = [
      shopFiling('a', '2026-01-01', '2026-03-31'),
      filing('b', '2026-01-01', '2026-01-31', { bookId: studio.id }),
    ];
    expect(status(filings)).toBe('partly-filed');
  });

  it('is none when every Book is left out', () => {
    expect(status([], { taxed: [] })).toBe('none');
  });

  it('never reads a labelled filing as filed, only as partly filed', () => {
    expect(status([q1({ taxLabel: 'GST' })])).toBe('partly-filed');
    expect(status([q1({ taxLabel: 'GST' })], { taxed: [] })).toBe('partly-filed');
    expect(status([q1({ taxLabel: 'GST' }), january])).toBe('partly-filed');
  });

  it('takes an empty label as no label', () => {
    expect(status([q1({ taxLabel: '' })])).toBe('filed');
  });

  it('is none with Home in view', () => {
    expect(status([q1()], { pick: 'home' })).toBe('none');
  });

  it('is none for All time', () => {
    expect(status([q1()], { period: ALL_TIME })).toBe('none');
  });

  it('reads a month, a year and custom dates the same way', () => {
    expect(status([q1()], { period: periodOf('month', date('2026-02-01')) })).toBe('filed');
    expect(status([q1()], { period: periodOf('year', date('2026-01-01')) })).toBe('partly-filed');
    const range = customPeriod(date('2026-03-25'), date('2026-04-24')) ?? ALL_TIME;
    expect(status([q1()], { period: range })).toBe('partly-filed');
  });

  it('leaves an archived Book out while another business Book is active', () => {
    const filings = [shopFiling('a', '2026-01-01', '2026-03-31')];
    expect(status(filings, { taxed: [shop.id, old.id] })).toBe('filed');
    const archived = [q1({ bookId: old.id })];
    expect(status(archived, { taxed: [] })).toBe('none');
  });

  it('counts the archived Books when none is active', () => {
    const books = [home, old];
    expect(status([q1({ bookId: old.id })], { books, taxed: [] })).toBe('filed');
    expect(status([], { books, taxed: [old.id] })).toBe('none');
    expect(status([january], { books, taxed: [] })).toBe('partly-filed');
  });
});

describe('filingsInPeriod', () => {
  const read = (
    filings: readonly TaxFiling[],
    {
      pick = 'all',
      books = BOOKS,
      period = Q1,
    }: { pick?: TaxBookPick; books?: readonly Book[]; period?: Period } = {},
  ) => {
    const { own, others } = filingsInPeriod({ period, pick, books, filings });
    return { own: own.map((f) => f.id), others: others.map((f) => f.id) };
  };

  it('gives the filing with these dates as own, and the others that share a day', () => {
    const filings = [
      january,
      q1(),
      filing('year', '2026-01-01', '2026-12-31'),
      filing('into', '2025-12-01', '2026-01-01'),
      filing('out', '2026-03-31', '2026-04-30'),
      filing('before', '2025-10-01', '2025-12-31'),
      filing('after', '2026-04-01', '2026-06-30'),
    ];
    expect(read(filings)).toEqual({ own: ['q1'], others: ['into', 'jan', 'year', 'out'] });
  });

  it('has no own filing for dates that only overlap the period', () => {
    const filings = [
      filing('short', '2026-01-01', '2026-03-30'),
      filing('late', '2026-01-02', '2026-03-31'),
    ];
    expect(read(filings)).toEqual({ own: [], others: ['short', 'late'] });
  });

  it('lists a labelled filing of the same dates among the others', () => {
    expect(read([q1({ taxLabel: 'GST' })])).toEqual({ own: [], others: ['q1'] });
    expect(read([q1({ taxLabel: '' })])).toEqual({ own: ['q1'], others: [] });
  });

  it('takes the filing of the stored Book as own, not one that only covers it', () => {
    const filings = [q1(), shopFiling('shop', '2026-01-01', '2026-03-31')];
    expect(read(filings)).toEqual({ own: ['q1'], others: ['shop'] });
    expect(read(filings, { pick: shop.id })).toEqual({ own: ['shop'], others: ['q1'] });
    expect(read([q1()], { pick: shop.id })).toEqual({ own: [], others: ['q1'] });
  });

  it.each([
    ['the only business Book, by its id, for all', 'all', shop.id],
    ['the only business Book, by its id, for business', 'business', shop.id],
    ['the only business Book, by its id, for that Book', shop.id, shop.id],
    ['all business Books, with one Book picked', shop.id, null],
  ] as const)('takes a filing for %s as own', (_name, pick, bookId) => {
    const books = [home, shop];
    expect(read([q1({ bookId })], { pick, books })).toEqual({ own: ['q1'], others: [] });
  });

  it('lists the filing of an archived Book, and only those of the Books in view', () => {
    const filings = [
      shopFiling('shop', '2026-01-01', '2026-01-31'),
      filing('old', '2026-01-01', '2026-01-31', { bookId: old.id }),
      filing('studio', '2026-01-01', '2026-01-31', { bookId: studio.id }),
    ];
    expect(read(filings).others).toEqual(['shop', 'studio', 'old']);
    expect(read(filings, { pick: 'business' }).others).toEqual(['shop', 'studio', 'old']);
    expect(read(filings, { pick: shop.id }).others).toEqual(['shop']);
  });

  // Plan §11 B9: two filings of one period are both own, oldest first.
  it.each([
    ['the older by creation', 2000, 1000, ['b', 'a']],
    ['the lower id when both were created together', 1000, 1000, ['a', 'b']],
  ])('lists both of two equal filings as own, first %s', (_name, first, second, own) => {
    const filings = [
      q1({ id: 'b' as TaxFilingId, createdAt: utcMillis(second) }),
      q1({ id: 'a' as TaxFilingId, createdAt: utcMillis(first) }),
    ];
    expect(read(filings)).toEqual({ own, others: [] });
  });

  it('sorts the others by first day, last day, Book order with all first, then id', () => {
    const filings = [
      filing('e', '2026-02-01', '2026-02-28'),
      filing('d', '2026-01-01', '2026-02-28'),
      filing('c', '2026-01-01', '2026-01-31', { bookId: studio.id }),
      filing('b', '2026-01-01', '2026-01-31', { bookId: shop.id }),
      filing('z', '2026-01-01', '2026-01-31'),
      filing('a', '2026-01-01', '2026-01-31'),
    ];
    expect(read(filings).others).toEqual(['a', 'z', 'b', 'c', 'd', 'e']);
  });

  it('gives nothing with Home in view', () => {
    expect(read([q1(), january], { pick: 'home' })).toEqual({ own: [], others: [] });
  });

  it('gives nothing for All time', () => {
    const over = { pick: 'business', period: ALL_TIME } as const;
    expect(read([q1(), january], over)).toEqual({ own: [], others: [] });
  });
});

/** The cases worked by hand in the build plan of the Tax Chip: what each tile reads. */
describe('the status by when a Book counts', () => {
  const stall = studio;
  const two = [home, shop, stall];
  const taxed = (of: Book, ...months: string[]) =>
    months.map((month) => ({ bookId: of.id, month: date(`2026-${month}-01`) }));
  const shopTax = taxed(shop, '01', '04', '07', '10');
  const by = (of: Book | null, from: string, to: string, taxLabel: string | null = null) =>
    filing(`${of?.id ?? 'all'}-${from}`, `2026-${from}`, `2026-${to}`, {
      bookId: of?.id ?? null,
      taxLabel,
    });
  const q1Of = (of: Book | null) => by(of, '01-01', '03-31');
  const q2Of = (of: Book | null) => by(of, '04-01', '06-30');
  const q3Of = (of: Book | null) => by(of, '07-01', '09-30');
  const shopToQ3 = [q1Of(shop), q2Of(shop), q3Of(shop)];
  const q = (number: 1 | 2 | 3 | 4) =>
    quarterOf(date(`2026-${String(number * 3).padStart(2, '0')}-01`));
  const month = (number: string) => periodOf('month', date(`2026-${number}-01`));

  const read = (
    books: readonly Book[],
    filings: readonly TaxFiling[],
    groups: ReturnType<typeof taxed>,
    period: Period,
    pick: TaxBookPick = 'all',
  ) =>
    taxPeriodStatus({
      period,
      pick,
      books,
      filings,
      taxedBooks: period.to === null ? [] : taxedUpTo(groups, period.to),
    });

  it('1: holds a quarter back for a Book that had its tax earlier', () => {
    const filings = [...shopToQ3, q1Of(stall), q2Of(stall)];
    const groups = [...shopTax, ...taxed(stall, '01')];
    const of = (pick: TaxBookPick) => read(two, filings, groups, q(3), pick);
    expect([of('all'), of(shop.id), of(stall.id)]).toEqual(['partly-filed', 'filed', 'none']);
    expect(read(two, filings, groups, q(4))).toBe('none');
  });

  it('2: counts a Book that had tax once and was never filed', () => {
    const groups = [...shopTax, ...taxed(stall, '02')];
    expect(read(two, shopToQ3, groups, q(3))).toBe('partly-filed');
    for (const period of [q(1), q(2), q(3), q(4)]) {
      expect(read(two, shopToQ3, groups, period, stall.id)).toBe('none');
    }
  });

  it('3: reads a gap between two filings of a Book', () => {
    const filings = [...shopToQ3, q1Of(stall), q3Of(stall)];
    const groups = [...shopTax, ...taxed(stall, '01')];
    expect([read(two, filings, groups, q(2)), read(two, filings, groups, q(3))]).toEqual([
      'partly-filed',
      'filed',
    ]);
    expect(read(two, filings, groups, q(2), stall.id)).toBe('none');
    expect(read(two, filings, groups, q(3), stall.id)).toBe('filed');
  });

  it('4: keeps nil returns filed when the first tax comes later', () => {
    const filings = [q1Of(null), q2Of(null)];
    const groups = taxed(shop, '10');
    const tiles = [q(1), q(2), q(3)].map((p) => read([home, shop], filings, groups, p));
    expect(tiles).toEqual(['filed', 'filed', 'none']);
  });

  it.each([
    ['October 4', []],
    ['October 5', ['10']],
  ])('5: reads Q3 as filed on %s, and nothing for the other Book', (_day, months) => {
    const filings = [q1Of(shop), q2Of(null), q3Of(shop)];
    const groups = [...shopTax, ...taxed(stall, ...months)];
    expect(read(two, filings, groups, q(3))).toBe('filed');
    expect(read(two, filings, groups, q(3), stall.id)).toBe('none');
  });

  it('6: leaves a new unused Book out after a filing for all Books', () => {
    const filings = [q1Of(shop), q2Of(null)];
    expect(read(two, filings, shopTax, q(3))).toBe('none');
    expect(read(two, [...filings, q3Of(shop)], shopTax, q(3))).toBe('filed');
    const alone = [q(1), q(2), q(3)].map((p) => read(two, filings, shopTax, p, stall.id));
    expect(alone).toEqual(['none', 'filed', 'none']);
  });

  it.each([
    ['2026-08-15', [], 'filed'],
    ['2026-08-20', [{ bookId: stall.id }], 'partly-filed'],
  ] as const)('7: counts custom dates to %s by days', (to, endDays, expected) => {
    const period = customPeriod(date('2026-08-01'), date(to)) ?? ALL_TIME;
    const groups = [...shopTax, ...taxed(stall, '08')];
    const filings = [by(shop, '08-01', to.slice(5))];
    const of = (pick: TaxBookPick) =>
      taxPeriodStatus({
        period,
        pick,
        books: two,
        filings,
        taxedBooks: taxedUpTo(groups, date(to), endDays),
      });
    expect([of('all'), of(stall.id)]).toEqual([expected, 'none']);
  });

  it('8: reads months the shop filed alone as a filed quarter', () => {
    const groups = taxed(shop, '07', '08', '09', '10');
    const filings = [by(null, '07-01', '07-31'), by(shop, '08-01', '08-31')];
    filings.push(by(shop, '09-01', '09-30'));
    expect(read(two, filings, groups, q(3))).toBe('filed');
    expect(read(two, filings, groups, month('08'), stall.id)).toBe('none');
    expect(read(two, filings, groups, q(3), stall.id)).toBe('partly-filed');
  });

  it('9: keeps July filed when a new Book has its first tax in August', () => {
    const groups = [...taxed(shop, '07', '08'), ...taxed(stall, '08')];
    const filings = [by(null, '07-01', '07-31')];
    expect(read(two, filings, groups, month('07'))).toBe('filed');
    expect(read(two, filings, groups, month('08'), stall.id)).toBe('none');
  });

  it.each([
    ['10a: that names the Book', shop],
    ['10b: for all Books', null],
  ])('%s, a labelled filing alone reads as partly filed', (_name, of) => {
    const filings = [by(of, '04-01', '06-30', 'GST')];
    expect(read([home, shop], filings, [], q(2))).toBe('partly-filed');
    expect(read([home, shop], filings, [], q(4))).toBe('none');
  });

  it('11: holds the filed quarter back once another Book has tax in it', () => {
    const consulting = book('consulting', { sortOrder: 2 });
    const books = [home, shop, consulting];
    const groups = [...shopTax, ...taxed(consulting, '07')];
    expect(read([home, shop], shopToQ3, shopTax, q(3))).toBe('filed');
    expect(read(books, shopToQ3, groups, q(3))).toBe('partly-filed');
    expect(read(books, shopToQ3, groups, q(3), consulting.id)).toBe('none');
  });
});
