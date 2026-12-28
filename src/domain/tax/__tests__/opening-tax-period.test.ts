import { describe, expect, it } from 'vitest';

import {
  HOME_BOOK_ID,
  openingTaxPeriod,
  type Book,
  type BookId,
  type TaxBookPick,
  type TaxFiling,
} from '../..';
import { filing } from './tax-filing-fixture';
import { book } from '../../recently-deleted/__tests__/fixtures';
import { date, home, old, shop, studio } from './tax-period-fixtures';

const BOOKS = [home, shop, studio, old];
const ARCHIVED_ONLY = [home, old];

/** The all-time tax read: `recent` had tax in the calendar year before today's, `ever` long ago. */
const groupsOf = (today: string, recent: readonly BookId[], ever = recent) =>
  ever.map((bookId) => ({
    bookId,
    month: recent.includes(bookId)
      ? date(`${String(Number(today.slice(0, 4)) - 1)}-08-01`)
      : date('2020-01-01'),
  }));

const open = (
  today: string,
  taxed: readonly BookId[],
  pick: TaxBookPick = 'all',
  books = BOOKS,
) => {
  const { period } = openingTaxPeriod({
    filings: [],
    taxed: groupsOf(today, taxed),
    pick,
    books,
    today: date(today),
  });
  return [period.from, period.to];
};

const Q3 = ['2026-07-01', '2026-09-30'];
const Q4 = ['2026-10-01', '2026-12-31'];
const Y2025 = ['2025-01-01', '2025-12-31'];
const Y2026 = ['2026-01-01', '2026-12-31'];

describe('openingTaxPeriod', () => {
  it('opens on the last year when a business Book has tax in it', () => {
    expect(open('2026-10-01', [shop.id])).toEqual(Y2025);
    expect(open('2027-01-01', [shop.id])).toEqual(Y2026);
  });

  it('opens on the year holding today with no tax in the last one', () => {
    expect(open('2026-10-01', [])).toEqual(Y2026);
  });

  it('opens on 2025 on the last day of 2026 for the business pick', () => {
    expect(open('2026-12-31', [studio.id], 'business')).toEqual(Y2025);
  });

  it('opens on today for Home, whatever Home holds', () => {
    expect(open('2026-10-01', [HOME_BOOK_ID, shop.id], 'home')).toEqual(Y2026);
  });

  it('ignores Home tax for All', () => {
    expect(open('2026-10-01', [HOME_BOOK_ID])).toEqual(Y2026);
  });

  it('looks at the picked Book only', () => {
    expect(open('2026-10-01', [studio.id], shop.id)).toEqual(Y2026);
    expect(open('2026-10-01', [studio.id], studio.id)).toEqual(Y2025);
  });

  it('ignores an archived Book while another business Book is active', () => {
    expect(open('2026-10-01', [old.id])).toEqual(Y2026);
    expect(open('2026-10-01', [old.id], 'business')).toEqual(Y2026);
  });

  it('looks at the archived Books when none is active', () => {
    expect(open('2026-10-01', [old.id], 'business', ARCHIVED_ONLY)).toEqual(Y2025);
    expect(open('2026-10-01', [old.id], 'all', ARCHIVED_ONLY)).toEqual(Y2025);
  });
});

describe('openingTaxPeriod with filings', () => {
  const next = (
    today: string,
    filings: readonly TaxFiling[],
    {
      pick = 'all',
      books = [home, shop],
      recent = [shop.id],
      ever = [shop.id],
    }: {
      pick?: TaxBookPick;
      books?: typeof BOOKS;
      recent?: readonly BookId[];
      ever?: readonly BookId[];
    } = {},
  ) => {
    const { period, bookId, filed } = openingTaxPeriod({
      filings,
      taxed: groupsOf(today, recent, ever),
      pick,
      books,
      today: date(today),
    });
    return [period.from, period.to, bookId, filed];
  };
  const q1 = filing('q1', '2026-01-01', '2026-03-31');
  const q3 = filing('q3', '2026-07-01', '2026-09-30');
  const q4 = filing('q4', '2026-10-01', '2026-12-31');

  it('follows the filing that ends last, not the one filed last', () => {
    const filings = [
      filing('q2', '2026-04-01', '2026-06-30', { filedOn: date('2026-07-01') }),
      filing('q1', '2026-01-01', '2026-03-31', { filedOn: date('2026-09-01') }),
    ];
    expect(next('2026-10-15', filings)).toEqual([...Q3, shop.id, false]);
  });

  it('follows the shorter of two that end on the same day', () => {
    const year = filing('year', '2026-01-01', '2026-12-31');
    const expected = ['2027-01-01', '2027-03-31', shop.id, false];
    expect(next('2027-02-01', [year, q4])).toEqual(expected);
    expect(next('2027-02-01', [q4, year])).toEqual(expected);
  });

  it.each([
    ['a month', '2026-09-01', '2026-09-30', '2026-11-15', '2026-10-01', '2026-10-31'],
    ['January', '2026-01-01', '2026-01-31', '2026-03-15', '2026-02-01', '2026-02-28'],
    ['a quarter', '2026-07-01', '2026-09-30', '2026-11-15', '2026-10-01', '2026-12-31'],
    ['a year', '2025-01-01', '2025-12-31', '2026-11-15', '2026-01-01', '2026-12-31'],
    ['two months', '2026-07-01', '2026-08-31', '2026-11-15', '2026-09-01', '2026-10-31'],
  ])('follows %s with as many months', (_name, from, to, today, nextFrom, nextTo) => {
    expect(next(today, [filing('a', from, to)])).toEqual([nextFrom, nextTo, shop.id, false]);
  });

  it.each([
    ['a whole February', '2028-02-29', '2028-03-01', '2028-03-31'],
    ['a February one day short', '2028-02-28', '2028-04-01', '2028-06-30'],
  ])('reads the end of %s in a leap year', (_name, to, nextFrom, nextTo) => {
    const filings = [filing('a', '2028-02-01', to)];
    expect(next('2028-04-10', filings)).toEqual([nextFrom, nextTo, shop.id, false]);
  });

  it.each([
    ['begins inside a month', '2026-03-25', '2026-06-30'],
    ['ends inside a month', '2026-04-01', '2026-06-24'],
  ])('opens on the quarter holding today after a range that %s', (_name, from, to) => {
    expect(next('2026-11-15', [filing('a', from, to)])).toEqual([...Q4, shop.id, false]);
  });

  it('stays on the latest filing while the next period has not begun', () => {
    expect(next('2026-09-30', [q3])).toEqual([...Q3, shop.id, true]);
    expect(next('2026-09-20', [q3])).toEqual([...Q3, shop.id, true]);
  });

  it('moves on as soon as the next period begins', () => {
    expect(next('2026-10-01', [q3])).toEqual([...Q4, shop.id, false]);
  });

  it('opens the quarter holding today as filed when a longer range covers it', () => {
    const range = filing('a', '2026-07-01', '2026-10-15');
    expect(next('2026-08-15', [range])).toEqual([...Q3, shop.id, true]);
  });

  it('never lets a labelled filing lead, or open as filed', () => {
    const labelled = filing('gst', '2026-10-01', '2026-12-31', { taxLabel: 'GST' });
    expect(next('2027-01-10', [q3, labelled])).toEqual([...Q4, shop.id, false]);
  });

  it('reads an empty label as no label', () => {
    expect(next('2027-01-10', [{ ...q4, taxLabel: '' }])).toEqual([
      '2027-01-01',
      '2027-03-31',
      shop.id,
      false,
    ]);
  });

  describe('with no filing that leads', () => {
    const labelled = [filing('gst', '2026-01-01', '2026-03-31', { taxLabel: 'GST' })];

    it.each([
      ['no filing', []],
      ['only labelled filings', labelled],
    ] as const)('opens on the last year when it has tax, with %s', (_name, filings) => {
      expect(next('2026-10-15', filings)).toEqual([...Y2025, shop.id, false]);
    });

    it.each([
      ['no filing', []],
      ['only labelled filings', labelled],
    ] as const)('opens on today with tax only before, with %s', (_name, filings) => {
      expect(next('2026-10-15', filings, { recent: [] })).toEqual([...Y2026, shop.id, false]);
    });

    it('leaves out a Book with no filing and no tax at all', () => {
      expect(next('2026-10-15', [], { recent: [], ever: [] })).toEqual([...Y2026, null, false]);
    });

    it('keeps a Book with only labelled filings and no tax', () => {
      expect(next('2026-10-15', labelled, { recent: [], ever: [] })).toEqual([
        ...Y2026,
        shop.id,
        false,
      ]);
    });
  });

  describe('with several Books', () => {
    const books = [home, studio, shop, old];
    const both = [shop.id, studio.id];
    const of = (bookId: BookId, id: string, from: string, to: string) =>
      filing(id, from, to, { bookId });
    const shopQ3 = of(shop.id, 'shop', '2026-07-01', '2026-09-30');

    it('names the unfiled Book when the shop filed its quarter early', () => {
      const over = { books, recent: [], ever: both };
      expect(next('2026-09-20', [shopQ3], over)).toEqual([...Y2026, studio.id, false]);
    });

    it('puts an unfiled Book before a filed one whose period ends first', () => {
      const april = of(shop.id, 'april', '2026-04-01', '2026-04-30');
      const over = { books, recent: [], ever: both };
      expect(next('2026-04-20', [april], over)).toEqual([...Y2026, studio.id, false]);
    });

    it('takes the period that ends first', () => {
      const filings = [
        of(shop.id, 'q1', '2026-01-01', '2026-03-31'),
        of(studio.id, 'march', '2026-03-01', '2026-03-31'),
      ];
      expect(next('2026-07-15', filings, { books })).toEqual([
        '2026-04-01',
        '2026-04-30',
        studio.id,
        false,
      ]);
    });

    it('takes Book order when nothing else differs', () => {
      const over = { books, recent: both, ever: both };
      expect(next('2026-10-15', [], over)).toEqual([...Y2025, shop.id, false]);
    });

    it('leaves a Book with nothing out beside one with a filing', () => {
      const studioQ1 = of(studio.id, 'q1', '2026-01-01', '2026-03-31');
      const over = { books, recent: [], ever: [] };
      expect(next('2026-05-15', [studioQ1], over)).toEqual([
        '2026-04-01',
        '2026-06-30',
        studio.id,
        false,
      ]);
    });

    it('gives a filing for all Books to each of them', () => {
      const over = { books, recent: [], ever: [] };
      expect(next('2026-05-15', [q1], over)).toEqual(['2026-04-01', '2026-06-30', shop.id, false]);
    });

    it('looks at the picked Book alone', () => {
      const over = { books, recent: both, ever: both, pick: shop.id };
      const studioMay = of(studio.id, 'may', '2026-05-01', '2026-05-31');
      expect(next('2026-10-15', [shopQ3, studioMay], over)).toEqual([...Q4, shop.id, false]);
    });

    it('looks past an archived Book while another is active', () => {
      const archived = of(old.id, 'old', '2026-01-01', '2026-01-31');
      expect(next('2026-10-15', [archived], { books })).toEqual([...Y2025, shop.id, false]);
    });
  });

  it('opens on today with no Book for Home, whatever is filed', () => {
    expect(next('2026-05-15', [q1], { pick: 'home' })).toEqual([...Y2026, null, false]);
  });
});

describe('openingTaxPeriod when the Books differ', () => {
  const books = [home, shop, studio];
  const differs = (
    today: string,
    filings: readonly TaxFiling[],
    recent: readonly BookId[],
    ever = recent,
  ) =>
    openingTaxPeriod({
      filings,
      taxed: groupsOf(today, recent, ever),
      pick: 'all',
      books,
      today: date(today),
    }).differs;
  const q3Of = (bookId: BookId | null) => filing('q3', '2026-07-01', '2026-09-30', { bookId });
  const both = [shop.id, studio.id];

  it('is true for another period', () => {
    expect(differs('2026-10-15', [q3Of(shop.id)], [studio.id], both)).toBe(true);
  });

  it('is true for another filed answer with the same period', () => {
    const studioQ2 = filing('q2', '2026-04-01', '2026-06-30', { bookId: studio.id });
    expect(differs('2026-09-20', [q3Of(shop.id), studioQ2], [], both)).toBe(true);
  });

  it.each([
    ['both unfiled on one period', [], '2026-10-15', both],
    ['both filed on one period', [q3Of(null)], '2026-09-20', []],
  ] as const)('is false with %s', (_name, filings, today, recent) => {
    expect(differs(today, filings, recent, both)).toBe(false);
  });

  it('is false when no Book counts', () => {
    expect(differs('2026-10-15', [], [])).toBe(false);
  });
});

/** The cases worked by hand in the build plan of the Tax Chip: what the report opens on. */
describe('openingTaxPeriod by when a Book counts', () => {
  const stall = studio;
  /** A second Book that comes before the shop in Book order, so that its period shows. */
  const early = book('early', { sortOrder: 0 });
  const two = [home, shop, stall];
  const taxed = (of: Book, ...months: string[]) =>
    months.map((month) => ({ bookId: of.id, month: date(`2026-${month}-01`) }));
  const shopTax = taxed(shop, '01', '04', '07');
  const by = (of: Book | null, from: string, to: string, taxLabel: string | null = null) =>
    filing(`${of?.id ?? 'all'}-${from}`, `2026-${from}`, `2026-${to}`, {
      bookId: of?.id ?? null,
      taxLabel,
    });
  const q1Of = (of: Book | null) => by(of, '01-01', '03-31');
  const q2Of = (of: Book | null) => by(of, '04-01', '06-30');
  const q3Of = (of: Book | null) => by(of, '07-01', '09-30');
  const shopToQ3 = [q1Of(shop), q2Of(shop), q3Of(shop)];
  const at = (
    books: readonly Book[],
    filings: readonly TaxFiling[],
    groups: ReturnType<typeof taxed>,
    { pick = 'all', today = '2026-10-10' }: { pick?: TaxBookPick; today?: string } = {},
  ) => {
    const opened = openingTaxPeriod({
      filings,
      taxed: groups,
      pick,
      books,
      today: date(today),
    });
    return [opened.period.from?.slice(5), opened.period.to?.slice(5), opened.bookId, opened.filed];
  };
  const unfiled = (from: string, to: string, of: Book) => [from, to, of.id, false];
  const q3 = (of: Book) => unfiled('07-01', '09-30', of);
  const q4 = (of: Book) => unfiled('10-01', '12-31', of);
  const year = (of: Book) => unfiled('01-01', '12-31', of);

  it('1: opens on the quarter of the Book whose tax was earlier', () => {
    const filings = [...shopToQ3, q1Of(stall), q2Of(stall)];
    const groups = [...shopTax, ...taxed(stall, '01')];
    expect(at(two, filings, groups)).toEqual(q3(stall));
    expect(at(two, filings, groups, { pick: stall.id })).toEqual(q3(stall));
    expect(at(two, filings, groups, { pick: shop.id })).toEqual(q4(shop));
  });

  it('2: opens on the year for a Book never filed, beside a filed one', () => {
    const groups = [...shopTax, ...taxed(stall, '02')];
    expect(at(two, shopToQ3, groups)).toEqual(q4(shop));
    expect(at(two, shopToQ3, groups, { pick: stall.id })).toEqual(year(stall));
  });

  it('3: is not pulled back by a gap', () => {
    const filings = [...shopToQ3, q1Of(stall), q3Of(stall)];
    const groups = [...shopTax, ...taxed(stall, '01')];
    expect(at(two, filings, groups)).toEqual(q4(shop));
    expect(at(two, filings, groups, { pick: stall.id })).toEqual(q4(stall));
  });

  it.each([
    ['2026-10-04', []],
    ['2026-10-05', ['10']],
  ])('4: stays on Q3 after nil returns on %s', (today, months) => {
    const groups = taxed(shop, ...months);
    const filings = [q1Of(null), q2Of(null)];
    expect(at([home, shop], filings, groups, { today })).toEqual(q3(shop));
    expect(at([home, shop], filings, groups, { today, pick: shop.id })).toEqual(q3(shop));
  });

  it('5: leaves the other Book out until it has tax, then steps it over Q3', () => {
    const books = [home, early, shop];
    const filings = [q1Of(shop), q2Of(null), q3Of(shop)];
    const before = [...shopTax, ...taxed(shop, '10')];
    const after = [...before, ...taxed(early, '10')];
    expect(at(books, filings, before, { today: '2026-10-04' })).toEqual(q4(shop));
    expect(at(books, filings, after, { today: '2026-10-05' })).toEqual(q4(early));
    for (const groups of [before, after]) {
      expect(at(books, filings, groups, { pick: early.id })).toEqual(q3(early));
    }
  });

  it('6: skips a new unused Book after a filing for all Books', () => {
    const books = [home, early, shop];
    const filings = [q1Of(shop), q2Of(null)];
    expect(at(books, filings, shopTax)).toEqual(q3(shop));
    expect(at(books, [...filings, q3Of(shop)], shopTax)).toEqual(q4(shop));
    expect(at(books, filings, shopTax, { pick: early.id })).toEqual(q3(early));
  });

  it('8: steps a new unused Book past today, so it is left out', () => {
    const books = [home, early, shop];
    const filings = [by(null, '07-01', '07-31'), by(shop, '08-01', '08-31')];
    filings.push(by(shop, '09-01', '09-30'));
    const groups = taxed(shop, '07', '08', '09', '10');
    expect(at(books, filings, groups)).toEqual(unfiled('10-01', '10-31', shop));
    expect(at(books, filings, groups, { pick: early.id })).toEqual(
      unfiled('08-01', '08-31', early),
    );
  });

  it('9: steps a new Book to the month of its first tax', () => {
    const books = [home, shop, stall];
    const today = '2026-09-10';
    const groups = [...taxed(shop, '05', '06', '07', '08', '09'), ...taxed(stall, '08')];
    const toMay = [by(null, '05-01', '05-31')];
    const toJuly = [...toMay, by(null, '06-01', '06-30'), by(null, '07-01', '07-31')];
    expect(at(books, toJuly, groups, { today })).toEqual(unfiled('08-01', '08-31', shop));
    expect(at(books, toMay, groups, { today })).toEqual(unfiled('06-01', '06-30', shop));
    expect(at(books, toMay, groups, { today, pick: stall.id })).toEqual(
      unfiled('06-01', '06-30', stall),
    );
    const shopOn = [by(shop, '06-01', '06-30'), by(shop, '07-01', '07-31')];
    shopOn.push(by(shop, '08-01', '08-31'));
    expect(at(books, [...toMay, ...shopOn], groups, { today })).toEqual(
      unfiled('08-01', '08-31', stall),
    );
  });

  it.each([
    ['10a: that names the Book', shop],
    ['10b: for all Books', null],
  ])('%s, a labelled filing alone opens on the year holding today', (_name, of) => {
    expect(at([home, shop], [by(of, '04-01', '06-30', 'GST')], [])).toEqual(year(shop));
  });

  it('11: opens on the filed Q3 until another Book has tax in it', () => {
    const books = [home, shop, stall];
    const today = '2026-09-25';
    expect(at([home, shop], shopToQ3, shopTax, { today })).toEqual([
      '07-01',
      '09-30',
      shop.id,
      true,
    ]);
    const groups = [...shopTax, ...taxed(stall, '07')];
    expect(at(books, shopToQ3, groups, { today })).toEqual(year(stall));
  });

  it('takes no step to a period that begins after today', () => {
    const books = [home, early, shop];
    // Early follows the Q1 filing for all Books; its only tax is in a quarter not begun.
    // The shop has filed Q2, so a step to Q3 would lead: unfiled comes before filed.
    const groups = [...shopTax, ...taxed(early, '08')];
    const today = '2026-06-10';
    const filings = [q1Of(null), q2Of(shop)];
    expect(at(books, filings, groups, { today })).toEqual(['04-01', '06-30', shop.id, true]);
  });

  it('counts a never-filed Book whose only tax is dated later this year', () => {
    const books = [home, early, shop];
    const groups = [...shopTax, ...taxed(early, '08')];
    const today = '2026-06-10';
    expect(at(books, [q1Of(shop)], groups, { today })).toEqual(unfiled('04-01', '06-30', shop));
    expect(at(books, [q1Of(shop)], groups, { today, pick: early.id })).toEqual(year(early));
  });
});
