/** The Tax Chip's answer, by the cases worked by hand in its build plan. */
import { describe, expect, it } from 'vitest';

import {
  openingTaxPeriod,
  taxBookIds,
  taxPeriodChip,
  taxPeriodChipTarget,
  type Book,
  type TaxBookPick,
  type TaxFiling,
  type TaxTotalsGroup,
} from '../..';
import { USD } from '../../__tests__/standard-entry-fixtures';
import { book } from '../../recently-deleted/__tests__/fixtures';
import { filing } from './tax-filing-fixture';
import { date, g, home, income, shop } from './tax-period-fixtures';

const stall = book('stall', { sortOrder: 2 });
const sideJob = book('side-job', { sortOrder: 2 });
const consulting = book('consulting', { sortOrder: 2 });
const newBook = book('new-book', { sortOrder: 2 });

/** Tax to pay of `net` in one month of 2026; every amount differs, so a wrong Book shows. */
const tax = (of: Book, month: string, net: number): TaxTotalsGroup =>
  g({ ...income, bookId: of.id, month: date(`2026-${month}-01`), amount: net * 10, tax: net });
const by = (of: Book | null, from: string, to: string, taxLabel: string | null = null) =>
  filing(`${of?.id ?? 'all'}-${from}`, `2026-${from}`, `2026-${to}`, {
    bookId: of?.id ?? null,
    taxLabel,
  });
const q1Of = (of: Book | null) => by(of, '01-01', '03-31');
const q2Of = (of: Book | null) => by(of, '04-01', '06-30');
const q3Of = (of: Book | null) => by(of, '07-01', '09-30');

const shopTax = [
  tax(shop, '01', 100),
  tax(shop, '04', 200),
  tax(shop, '07', 300),
  tax(shop, '10', 400),
];
const shopToQ3 = [q1Of(shop), q2Of(shop), q3Of(shop)];

/** As the screen does it: the opening, its target, then the groups of the target alone. */
function chipOf(
  books: readonly Book[],
  filings: readonly TaxFiling[],
  groups: readonly TaxTotalsGroup[],
  { pick = 'all', today = '2026-10-10' }: { pick?: TaxBookPick; today?: string } = {},
) {
  const now = date(today);
  const opening = openingTaxPeriod({ filings, taxed: groups, pick, books, today: now });
  const target = taxPeriodChipTarget(opening, pick);
  if (target === null) return null;
  const { from, to } = target.period;
  const ids = taxBookIds(target.pick, books);
  const inPeriod = groups.filter(
    (group) =>
      from !== null && group.month >= from && group.month <= to && ids.includes(group.bookId),
  );
  const chip = taxPeriodChip({
    target,
    books,
    filings,
    taxed: groups,
    groups: inPeriod,
    today: now,
  });
  return { period: [from, to], pick: target.pick, bookId: target.bookId, ...chip };
}

const Q3 = ['2026-07-01', '2026-09-30'];
const Q4 = ['2026-10-01', '2026-12-31'];
const YEAR = ['2026-01-01', '2026-12-31'];
const JUNE = ['2026-06-01', '2026-06-30'];
const AUGUST = ['2026-08-01', '2026-08-31'];
const OCTOBER = ['2026-10-01', '2026-10-31'];

const nothing = { kind: 'none' };
const net = (amount: number) => ({ kind: 'net', currency: USD, net: amount });

/** A chip with no name, which opens the pick of the top bar. */
const plain = (pick: TaxBookPick, period: string[], hasEnded: boolean, amount: object) => ({
  period,
  pick,
  bookId: null,
  status: 'none',
  hasEnded,
  net: amount,
});
/** A chip that names its Book and opens it. */
const named = (of: Book, period: string[], hasEnded: boolean, amount: object) => ({
  ...plain(of.id, period, hasEnded, amount),
  bookId: of.id,
});

describe('taxPeriodChip', () => {
  it('case 1: names the stall for its unfiled Q3', () => {
    const books = [home, shop, stall];
    const filings = [...shopToQ3, q1Of(stall), q2Of(stall)];
    const groups = [...shopTax, tax(stall, '01', 70)];
    expect(chipOf(books, filings, groups)).toEqual(named(stall, Q3, true, nothing));
    expect(chipOf(books, filings, groups, { pick: stall.id })).toEqual(
      plain(stall.id, Q3, true, nothing),
    );
    expect(chipOf(books, filings, groups, { pick: shop.id })).toEqual(
      plain(shop.id, Q4, false, net(400)),
    );
  });

  it('case 2: stays on Q4 beside a side job that was never filed', () => {
    const books = [home, shop, sideJob];
    const groups = [...shopTax, tax(sideJob, '02', 70)];
    expect(chipOf(books, shopToQ3, groups)).toEqual(named(shop, Q4, false, net(400)));
    expect(chipOf(books, shopToQ3, groups, { pick: sideJob.id })).toEqual(
      plain(sideJob.id, YEAR, false, net(70)),
    );
  });

  it('case 3: is not pulled back by a gap', () => {
    const books = [home, shop, stall];
    const filings = [...shopToQ3, q1Of(stall), q3Of(stall)];
    const groups = [...shopTax, tax(stall, '01', 70)];
    expect(chipOf(books, filings, groups)).toEqual(plain('all', Q4, false, net(400)));
    expect(chipOf(books, filings, groups, { pick: stall.id })).toEqual(
      plain(stall.id, Q4, false, nothing),
    );
  });

  it.each([
    ['October 4', '2026-10-04', []],
    ['October 5', '2026-10-05', [tax(shop, '10', 400)]],
  ])('case 4, %s: stays on Q3 after nil returns', (_day, today, groups) => {
    const books = [home, shop];
    const filings = [q1Of(null), q2Of(null)];
    expect(chipOf(books, filings, groups, { today })).toEqual(plain('all', Q3, true, nothing));
    expect(chipOf(books, filings, groups, { today, pick: shop.id })).toEqual(
      plain(shop.id, Q3, true, nothing),
    );
  });

  it.each([
    ['October 4', '2026-10-04', shopTax, 400],
    ['October 5', '2026-10-05', [...shopTax, tax(consulting, '10', 70)], 470],
  ])('case 5, %s: reads Q4 with no name', (_day, today, groups, amount) => {
    const books = [home, shop, consulting];
    const filings = [q1Of(shop), q2Of(null), q3Of(shop)];
    expect(chipOf(books, filings, groups, { today })).toEqual(plain('all', Q4, false, net(amount)));
    expect(chipOf(books, filings, groups, { today, pick: consulting.id })).toEqual(
      plain(consulting.id, Q3, true, nothing),
    );
  });

  it('case 6: skips a new unused Book, before and after the shop files Q3', () => {
    const books = [home, shop, newBook];
    const filings = [q1Of(shop), q2Of(null)];
    const filed = [...filings, q3Of(shop)];
    expect(chipOf(books, filings, shopTax)).toEqual(plain('all', Q3, true, net(300)));
    expect(chipOf(books, filed, shopTax)).toEqual(plain('all', Q4, false, net(400)));
    for (const either of [filings, filed]) {
      expect(chipOf(books, either, shopTax, { pick: newBook.id })).toEqual(
        plain(newBook.id, Q3, true, nothing),
      );
    }
  });

  it.each([
    ['', [q1Of(shop), q2Of(shop)]],
    [' and filed Q3 too', shopToQ3],
  ])(
    'case 7: names the shop beside consulting never filed, after custom dates%s',
    (_name, quarters) => {
      const books = [home, shop, consulting];
      const filings = [...quarters, by(shop, '08-01', '08-15')];
      const groups = [...shopTax, tax(consulting, '08', 70)];
      expect(chipOf(books, filings, groups)).toEqual(named(shop, Q4, false, net(400)));
      expect(chipOf(books, filings, groups, { pick: consulting.id })).toEqual(
        plain(consulting.id, YEAR, false, net(70)),
      );
      expect(chipOf(books, filings, groups, { pick: shop.id })).toEqual(
        plain(shop.id, Q4, false, net(400)),
      );
    },
  );

  it('case 8: reads October beside a new unused Book', () => {
    const books = [home, shop, newBook];
    const filings = [q1Of(shop), q2Of(shop), by(null, '07-01', '07-31')];
    filings.push(by(shop, '08-01', '08-31'), by(shop, '09-01', '09-30'));
    const groups = [...shopTax, tax(shop, '08', 310), tax(shop, '09', 320)];
    expect(chipOf(books, filings, groups)).toEqual(plain('all', OCTOBER, false, net(400)));
    expect(chipOf(books, filings, groups, { pick: newBook.id })).toEqual(
      plain(newBook.id, AUGUST, true, nothing),
    );
  });

  it('case 9: reads August, and names the shop when it was filed only to May', () => {
    const books = [home, shop, newBook];
    const today = '2026-09-10';
    const groups = [
      tax(shop, '05', 250),
      tax(shop, '06', 260),
      tax(shop, '07', 300),
      tax(shop, '08', 310),
      tax(shop, '09', 320),
      tax(newBook, '08', 70),
    ];
    const toMay = [by(null, '05-01', '05-31')];
    const toJuly = [...toMay, by(null, '06-01', '06-30'), by(null, '07-01', '07-31')];
    expect(chipOf(books, toJuly, groups, { today })).toEqual(plain('all', AUGUST, true, net(380)));
    expect(chipOf(books, toJuly, groups, { today, pick: newBook.id })).toEqual(
      plain(newBook.id, AUGUST, true, net(70)),
    );
    expect(chipOf(books, toMay, groups, { today })).toEqual(named(shop, JUNE, true, net(260)));
    // Alone, the new Book has no sign of its own by June 30: the filing for all Books counts it.
    expect(chipOf(books, toMay, groups, { today, pick: newBook.id })).toEqual(
      plain(newBook.id, JUNE, true, nothing),
    );
  });

  it.each([
    ['case 10a: a labelled filing that names the Book', shop],
    ['case 10b: a labelled filing for all Books', null],
  ])('%s alone reads the year', (_name, of) => {
    const books = [home, shop];
    const filings = [by(of, '04-01', '06-30', 'A')];
    // The labelled filing lies inside the year, so the year is partly filed.
    const year = (pick: TaxBookPick) => ({
      ...plain(pick, YEAR, false, nothing),
      status: 'partly-filed',
    });
    expect(chipOf(books, filings, [])).toEqual(year('all'));
    expect(chipOf(books, filings, [], { pick: shop.id })).toEqual(year(shop.id));
  });

  it('case 11: reads the filed Q3 until consulting has tax, then its year', () => {
    const today = '2026-09-25';
    expect(chipOf([home, shop], shopToQ3, shopTax, { today })).toEqual({
      ...plain('all', Q3, false, net(300)),
      status: 'filed',
    });
    const books = [home, shop, consulting];
    const groups = [...shopTax, tax(consulting, '07', 70)];
    expect(chipOf(books, shopToQ3, groups, { today })).toEqual(
      named(consulting, YEAR, false, net(70)),
    );
    expect(chipOf(books, shopToQ3, groups, { today, pick: consulting.id })).toEqual(
      plain(consulting.id, YEAR, false, net(70)),
    );
  });

  it('X37: says partly filed for tax dated after today, though the opening says filed', () => {
    const c = book('c');
    const d = book('d', { sortOrder: 2 });
    const books = [home, c, d];
    // D follows the Q1 filing for all Books: its tax begins in Q3, not begun, so it is left out.
    const filings = [by(c, '01-01', '12-31'), q1Of(null)];
    const groups = [tax(c, '01', 100), tax(d, '08', 70)];
    const today = '2026-06-10';
    const opening = openingTaxPeriod({
      filings,
      taxed: groups,
      pick: 'business',
      books,
      today: date(today),
    });
    expect(opening.filed).toBe(true);
    expect(chipOf(books, filings, groups, { pick: 'business', today })).toEqual({
      ...plain('business', YEAR, false, net(170)),
      status: 'partly-filed',
    });
  });

  it('names a never-filed Book for the year of its tax dated after today', () => {
    const c = book('c');
    const d = book('d', { sortOrder: 2 });
    const filings = [by(c, '01-01', '12-31')];
    const groups = [tax(c, '01', 100), tax(d, '08', 70)];
    expect(
      chipOf([home, c, d], filings, groups, { pick: 'business', today: '2026-06-10' }),
    ).toEqual(named(d, YEAR, false, net(70)));
  });

  it('X39: stays on a filed period that has not begun', () => {
    const filings = [by(null, '10-01', '10-31')];
    const groups = [tax(shop, '07', 300)];
    expect(chipOf([home, shop], filings, groups, { today: '2026-09-19' })).toEqual({
      ...plain('all', OCTOBER, false, nothing),
      status: 'filed',
    });
  });

  it('runs on the last day of a period and has ended the next day', () => {
    const groups = [tax(shop, '07', 300)];
    const filings = [q2Of(shop)];
    expect(chipOf([home, shop], filings, groups, { today: '2026-09-30' })).toEqual(
      plain('all', Q3, false, net(300)),
    );
    expect(chipOf([home, shop], filings, groups, { today: '2026-10-01' })).toEqual(
      plain('all', Q3, true, net(300)),
    );
  });

  it('has no chip when no Book counts', () => {
    expect(chipOf([home, shop], [], [])).toBeNull();
    expect(chipOf([home, shop], shopToQ3, shopTax, { pick: 'home' })).toBeNull();
  });
});
