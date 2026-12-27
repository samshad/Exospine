import { describe, expect, it } from 'vitest';

import {
  createCurrencyRegistry,
  DEFAULT_MARKS,
  EMPTY_REPORT_FILTER,
  HOME_BOOK_ID,
  minorUnits,
  parseAccountId,
  parseCategoryId,
  parseCurrencyCode,
  reportEntryMatches,
  taxRateFromThousandths,
  withTaxSetting,
  type Book,
  type BookId,
  type CurrencyCode,
  type Entry,
  type NumberMarks,
  type Period,
  type ReportFilter,
  type ReportMatchContext,
} from '../..';
import {
  account,
  category,
  day,
  EUR,
  standardEntry,
} from '../../__tests__/standard-entry-fixtures';
import { biz, must } from '../../entries/__tests__/transfer-fixtures';

const registry = must(createCurrencyRegistry());
const december: Period = { kind: 'month', from: day('2026-12-01'), to: day('2026-12-31') };
const cat = (id: string) => must(parseCategoryId(id));
const acct = (id: string) => must(parseAccountId(id));
const studio = biz('studio');
const late = biz('later', { isArchived: true });

const categories = new Map(
  [
    category('food'),
    category('coffee', { parentId: cat('food') }),
    category('rent'),
    category('pay', { kind: 'income' }),
  ].map((c) => [c.id, c]),
);
const accounts = new Map(
  [account({ id: acct('cash') }), account({ id: acct('card') })].map((a) => [a.id, a]),
);

function ctx(over: Partial<ReportMatchContext> = {}): ReportMatchContext {
  return {
    period: december,
    accounts,
    categories,
    books: [studio, late],
    marks: DEFAULT_MARKS,
    info: (code: CurrencyCode) => must(registry.find(code)),
    ...over,
  };
}

const f = (over: Partial<ReportFilter> = {}): ReportFilter => ({ ...EMPTY_REPORT_FILTER, ...over });
const entry = (over: Partial<Entry> = {}) => standardEntry({ accountId: acct('cash'), ...over });
const matches = (e: Entry, filter: ReportFilter = f(), over: Partial<ReportMatchContext> = {}) =>
  reportEntryMatches(e, filter, ctx(over));
const rate = (thousandths: number) => must(taxRateFromThousandths(thousandths));
const tax = (n: number) => must(minorUnits(n));

describe('which Entries count', () => {
  it('takes Standard, Refund and categorised loan rows, Posted only', () => {
    expect(matches(entry())).toBe(true);
    expect(matches(entry({ direction: 'inflow' }))).toBe(true); // a Refund of an Expense
    expect(matches(entry({ kind: 'loan-payment' }))).toBe(true);
    expect(matches(entry({ kind: 'loan-forgiveness' }))).toBe(true);
    expect(matches(entry({ status: 'scheduled' }))).toBe(false);
    expect(matches(entry({ status: 'skipped' }))).toBe(false);
  });

  it('never takes Transfers, Corrections, loan Principal or an uncategorised row', () => {
    for (const kind of ['transfer', 'balance-correction', 'loan-principal'] as const) {
      expect(matches(entry({ kind })), kind).toBe(false);
    }
    expect(matches(entry({ categoryId: null }))).toBe(false);
    expect(matches(entry({ kind: 'loan-payment', categoryId: null }))).toBe(false);
  });
});

describe('each filter group', () => {
  it('narrows by the dates the period resolved to, ends included', () => {
    expect(matches(entry({ occurredOn: day('2026-12-01') }))).toBe(true);
    expect(matches(entry({ occurredOn: day('2026-12-31') }))).toBe(true);
    expect(matches(entry({ occurredOn: day('2026-11-30') }))).toBe(false);
    expect(matches(entry({ occurredOn: day('2027-01-01') }))).toBe(false);
    const all: Period = { kind: 'all-time', from: null, to: null };
    expect(matches(entry({ occurredOn: day('2020-01-01') }), f(), { period: all })).toBe(true);
  });

  it('narrows by Type, Account, Category, Subcategory, currency and search', () => {
    expect(
      matches(entry({ categoryId: cat('pay'), direction: 'inflow' }), f({ side: 'expense' })),
    ).toBe(false);
    expect(matches(entry(), f({ side: 'expense' }))).toBe(true);
    expect(matches(entry(), f({ accountIds: [acct('card')] }))).toBe(false);
    expect(matches(entry(), f({ accountIds: [acct('card'), acct('cash')] }))).toBe(true);
    expect(matches(entry(), f({ categoryIds: [cat('rent')] }))).toBe(false);
    expect(matches(entry({ title: 'Big milk run' }), f({ search: 'milk' }))).toBe(true);
    expect(matches(entry({ title: 'Bread' }), f({ search: 'milk' }))).toBe(false);
    const eur = account({ id: acct('euro'), currency: EUR });
    const withEuro = ctx({ accounts: new Map([...accounts, [eur.id, eur]]) });
    const e = entry({ accountId: eur.id, currency: EUR });
    expect(
      reportEntryMatches(e, f({ currencies: [must(parseCurrencyCode('USD'))] }), withEuro),
    ).toBe(false);
    expect(reportEntryMatches(e, f({ currencies: [EUR] }), withEuro)).toBe(true);
  });

  it('honours Not these categories and No subcategory', () => {
    const food = entry({ categoryId: cat('food') });
    const rent = entry({ categoryId: cat('rent') });
    const coffee = entry({ categoryId: cat('food'), subcategoryId: cat('coffee') });
    const not = f({ categoryIds: [cat('food')], notTheseCategories: true });
    expect(matches(food, not)).toBe(false);
    expect(matches(rent, not)).toBe(true);
    const bare = f({ categoryIds: [cat('food')], noSubcategory: true });
    expect(matches(food, bare)).toBe(true);
    expect(matches(coffee, bare)).toBe(false);
  });

  it('matches a closed Account and an archived Category like any other', () => {
    const closed = account({ id: acct('old'), isClosed: true });
    const shelved = category('shelved', { isArchived: true });
    const records = ctx({
      accounts: new Map([...accounts, [closed.id, closed]]),
      categories: new Map([...categories, [shelved.id, shelved]]),
    });
    const e = entry({ accountId: closed.id, categoryId: shelved.id });
    const filter = f({ accountIds: [closed.id], categoryIds: [shelved.id] });
    expect(reportEntryMatches(e, filter, records)).toBe(true);
  });

  it('needs every group to match when several are mixed', () => {
    const mixed = f({
      accountIds: [acct('cash')],
      side: 'expense',
      categoryIds: [cat('food')],
      search: 'milk',
      minAmount: '1',
      books: ['home'],
      tax: { kind: 'without' },
    });
    const hit = entry({ categoryId: cat('food'), title: 'milk', bookId: HOME_BOOK_ID });
    expect(matches(hit, mixed)).toBe(true);
    expect(matches({ ...hit, accountId: acct('card') }, mixed)).toBe(false);
    expect(matches({ ...hit, categoryId: cat('rent') }, mixed)).toBe(false);
    expect(matches({ ...hit, title: 'bread' }, mixed)).toBe(false);
    expect(matches({ ...hit, bookId: studio.id }, mixed)).toBe(false);
    expect(matches({ ...hit, taxAmount: tax(5) }, mixed)).toBe(false);
  });

  it('lets a deleted id match nothing', () => {
    expect(matches(entry(), f({ accountIds: [acct('gone')] }))).toBe(false);
    expect(matches(entry(), f({ categoryIds: [cat('gone')] }))).toBe(false);
    expect(matches(entry(), f({ books: ['nobook' as BookId] }))).toBe(false);
  });

  it('reads amount bounds with the number marks', () => {
    const comma: NumberMarks = { decimal: ',', thousands: '.' };
    const fifty = entry({ amount: must(minorUnits(5000)) });
    const other = entry({ amount: must(minorUnits(5001)) });
    const filter = f({ minAmount: '50,00', maxAmount: '50,00' });
    expect(matches(fifty, filter, { marks: comma })).toBe(true);
    expect(matches(other, filter, { marks: comma })).toBe(false);
  });
});

describe('Books', () => {
  const home = entry({ bookId: HOME_BOOK_ID });
  const inStudio = entry({ bookId: studio.id });
  const inLate = entry({ bookId: late.id });
  const has = (picks: ReportFilter['books'], books: readonly Book[] = [studio, late]) =>
    [home, inStudio, inLate].map((e) => matches(e, f({ books: picks }), { books }));

  it('All books takes every Entry', () => {
    expect(has([])).toEqual([true, true, true]);
    expect(has(['home'])).toEqual([true, false, false]);
  });

  it('Business takes every Business Book now, archived and later ones too', () => {
    expect(has(['business'])).toEqual([false, true, true]);
    const newest = biz('newest');
    const entryInNewest = entry({ bookId: newest.id });
    expect(
      matches(entryInNewest, f({ books: ['business'] }), { books: [studio, late, newest] }),
    ).toBe(true);
    expect(matches(entryInNewest, f({ books: ['business'] }), { books: [studio, late] })).toBe(
      false,
    );
  });

  it('a named set stays exact and mixes with Home', () => {
    expect(has([studio.id])).toEqual([false, true, false]);
    expect(has(['home', studio.id])).toEqual([true, true, false]);
  });
});

describe('Tax', () => {
  const none = entry();
  const rated = entry({ taxRate: rate(13_000), taxAmount: tax(130) });
  const zero = entry({ taxRate: rate(0), taxAmount: tax(0) });
  const manual = entry({ taxAmount: tax(50) });
  const only = (kind: ReportFilter['tax']) =>
    [none, rated, zero, manual].map((e) => matches(e, f({ tax: kind })));

  it('Any takes all', () => {
    expect(only({ kind: 'any' })).toEqual([true, true, true, true]);
  });

  it('With tax is any tax field set, 0% and a hand-entered amount included', () => {
    expect(only({ kind: 'with' })).toEqual([false, true, true, true]);
  });

  it('Without tax is no tax field set', () => {
    expect(only({ kind: 'without' })).toEqual([true, false, false, false]);
  });

  it('a specific rate equals the rate as typed, 0% too, and an unreadable rate narrows nothing', () => {
    expect(only({ kind: 'rate', rateText: '13' })).toEqual([false, true, false, false]);
    expect(only({ kind: 'rate', rateText: '0' })).toEqual([false, false, true, false]);
    expect(only({ kind: 'rate', rateText: 'abc' })).toEqual([true, true, true, true]);
  });

  it('reads the rate with the number marks', () => {
    const comma: NumberMarks = { decimal: ',', thousands: '.' };
    const half = entry({ taxRate: rate(5_500), taxAmount: tax(55) });
    expect(matches(half, f({ tax: { kind: 'rate', rateText: '5,5' } }), { marks: comma })).toBe(
      true,
    );
  });

  it('is ignored when Tax is off', () => {
    const stored = f({ tax: { kind: 'with' } });
    expect(matches(none, withTaxSetting(stored, false))).toBe(true);
    expect(matches(none, withTaxSetting(stored, true))).toBe(false);
  });
});
