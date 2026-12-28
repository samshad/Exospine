import { describe, expect, it } from 'vitest';

import {
  entryDefaults,
  HOME_BOOK_ID,
  touchedFilings,
  utcMillis,
  type AccountId,
  type BookId,
  type Entry,
  type EntryId,
  type GuardedEntry,
  type TaxFiling,
  type TaxFilingId,
} from '../..';
import { day, EUR, USD } from '../../__tests__/standard-entry-fixtures';
import { bookId, money as m } from '../../budgets/__tests__/budget-fixtures';
import {
  BOOKS,
  CATEGORIES,
  categoryId,
  home,
  odd,
  old,
  rate,
  shop,
  studio,
} from './tax-period-fixtures';
import { filing } from './tax-filing-fixture';

const april = filing('april', '2026-04-01', '2026-04-30');
const may = filing('may', '2026-05-01', '2026-05-31');
const year = filing('year', '2026-01-01', '2026-12-31');

/** A Posted, taxed expense in the shop, dated in April. */
const row = (over: Partial<Entry> = {}): Entry => ({
  id: 'e1' as EntryId,
  accountId: 'acc1' as AccountId,
  categoryId: categoryId('supplies'),
  subcategoryId: null,
  kind: 'standard',
  direction: 'outflow',
  status: 'posted',
  amount: m(1000),
  currency: USD,
  occurredOn: day('2026-04-10'),
  title: 'Paper',
  note: '',
  bookId: shop.id,
  ...entryDefaults(utcMillis(1000)),
  taxRate: rate('13'),
  taxAmount: m(115),
  taxLabel: 'GST',
  ...over,
});

interface Write {
  before?: readonly GuardedEntry[];
  after?: readonly GuardedEntry[];
  filings?: readonly TaxFiling[];
}

const guard = ({ before = [], after = [], filings = [april, may] }: Write) =>
  touchedFilings({ before, after, filings, books: BOOKS, categories: CATEGORIES });

const touched = (write: Write) => guard(write)?.filings.map((f) => f.id) ?? [];

const edit = (change: Partial<Entry>, from: Partial<Entry> = {}, filings?: readonly TaxFiling[]) =>
  touched({
    before: [row(from)],
    after: [row({ ...from, ...change })],
    ...(filings && { filings }),
  });

describe('touchedFilings: compared values', () => {
  it.each<[string, Partial<Entry>]>([
    ['amount', { amount: m(900) }],
    ['currency', { currency: EUR }],
    ['tax amount', { taxAmount: m(100) }],
    ['tax removed', { taxAmount: null, taxRate: null, taxLabel: null }],
    ['tax rate', { taxRate: rate('5') }],
    ['tax label', { taxLabel: 'VAT' }],
    ['Book', { bookId: studio.id }],
    ['Category side', { categoryId: categoryId('sales') }],
    ['direction', { direction: 'inflow' }],
  ])('touches the filing when the %s changes', (_name, change) => {
    expect(edit(change)).toEqual(['april']);
    expect(edit({ ...change, occurredOn: day('2026-05-10') })).toEqual(['april', 'may']);
  });

  it('looks at the old and the new date', () => {
    const toMay = { occurredOn: day('2026-05-10') };
    expect(edit(toMay, {}, [april])).toEqual(['april']);
    expect(edit(toMay, {}, [may])).toEqual(['may']);
    expect(edit(toMay)).toEqual(['april', 'may']);
  });

  it('counts both ends of the Tax Period', () => {
    for (const date of ['2026-04-01', '2026-04-30']) {
      expect(touched({ after: [row({ occurredOn: day(date) })] })).toEqual(['april']);
    }
    for (const date of ['2026-03-31', '2026-06-01']) {
      expect(guard({ after: [row({ occurredOn: day(date) })] })).toBeNull();
    }
  });

  it.each<[string, Partial<Entry>, Partial<Entry>]>([
    ['Posted from waiting', { status: 'scheduled' }, { status: 'posted' }],
    ['Posted to skipped', { status: 'posted' }, { status: 'skipped' }],
  ])('touches the filing when a row goes %s', (_name, from, change) => {
    expect(edit(change, from)).toEqual(['april']);
  });

  it('judges a row that becomes Posted at its new date', () => {
    const from = { status: 'scheduled' } as const;
    const change = { status: 'posted', occurredOn: day('2026-05-10') } as const;
    expect(edit(change, from)).toEqual(['may']);
  });
});

describe('touchedFilings: Books', () => {
  it.each<[string, BookId, BookId]>([
    ['from Home into a Business Book', HOME_BOOK_ID, shop.id],
    ['from a Business Book to Home', shop.id, HOME_BOOK_ID],
    ['from Home into an archived Business Book', HOME_BOOK_ID, old.id],
    ['from an archived Business Book to Home', old.id, HOME_BOOK_ID],
  ])('touches the filing on a move %s', (_name, from, to) => {
    expect(edit({ bookId: to }, { bookId: from }, [april])).toEqual(['april']);
  });

  it('judges the Book of each side by itself', () => {
    const shopOnly = filing('shop-april', '2026-04-01', '2026-04-30', { bookId: shop.id });
    const studioOnly = filing('studio-april', '2026-04-01', '2026-04-30', { bookId: studio.id });
    expect(edit({ bookId: studio.id }, {}, [shopOnly])).toEqual(['shop-april']);
    expect(edit({ bookId: studio.id }, {}, [studioOnly])).toEqual(['studio-april']);
    expect(edit({ amount: m(1) }, {}, [studioOnly])).toEqual([]);
  });
});

describe('touchedFilings: a row on one side only', () => {
  const refund = { direction: 'inflow' } as const;

  it.each<[string, Write]>([
    ['new, copied or restored', { after: [row()] }],
    ['deleted or converted', { before: [row()] }],
    ['a new Refund', { after: [row(refund)] }],
    ['a deleted Refund', { before: [row(refund)] }],
    ['untaxed', { after: [row({ taxAmount: null, taxRate: null, taxLabel: null })] }],
  ])('touches the filing when the row is %s', (_name, write) => {
    expect(touched(write)).toEqual(['april']);
  });
});

describe('touchedFilings: never asks', () => {
  const filings = [year];

  it.each<[string, Partial<Entry>]>([
    ['a waiting Entry', { status: 'scheduled' }],
    ['a Skipped Entry', { status: 'skipped' }],
    ['a Transfer', { kind: 'transfer' }],
    ['a Balance Correction', { kind: 'balance-correction' }],
    ['money lent or borrowed on a Loan', { kind: 'loan-principal' }],
    ['money forgiven on a Loan', { kind: 'loan-forgiveness' }],
  ])('for %s', (_name, over) => {
    expect(guard({ after: [row(over)], filings })).toBeNull();
    expect(guard({ before: [row(over)], filings })).toBeNull();
  });

  it.each<[string, Partial<Entry>]>([
    ['title', { title: 'Pens' }],
    ['note', { note: 'receipt 12' }],
    ['Account (also an Account Merge or close)', { accountId: 'acc2' as AccountId }],
    ['Category within a Side (also a Category Merge)', { categoryId: categoryId('office') }],
    [
      'level of the Category within a Kind',
      { categoryId: categoryId('office'), subcategoryId: categoryId('paper') },
    ],
    ['Tax Rate link', { taxRateId: 'rate-1' }],
    ['manual tax mark', { taxIsManual: true }],
    ['Budget link', { manualBudgetId: 'budget-1', excludedBudgetIds: ['budget-2'] }],
    ['Goal link', { goalId: 'goal-1' }],
    ['Loan link', { loanId: 'loan-1' }],
    ['due date', { dueOn: day('2026-05-01') }],
  ])('when only the %s changes', (_name, change) => {
    expect(edit(change, {}, filings)).toEqual([]);
  });

  it('when an empty tax label becomes no label', () => {
    expect(edit({ taxLabel: null }, { taxLabel: '' }, filings)).toEqual([]);
  });
});

describe('touchedFilings: a filing with a tax label', () => {
  const gst = filing('gst', '2026-04-01', '2026-04-30', { taxLabel: 'GST' });
  const amount = { amount: m(900) };

  it.each<[string, TaxFiling, string | null, string[]]>([
    ['the same label', gst, 'GST', ['gst']],
    ['no label', gst, null, ['gst']],
    ['an empty label', gst, '', ['gst']],
    ['another label', gst, 'VAT', []],
    ['any label when the filing has none', april, 'VAT', ['april']],
    ['any label when the filing has an empty one', { ...april, taxLabel: '' }, 'VAT', ['april']],
  ])('covers an Entry with %s', (_name, own, label, ids) => {
    expect(edit(amount, { taxLabel: label }, [own])).toEqual(ids);
  });

  it('judges the label of each side by itself', () => {
    expect(edit({ taxLabel: 'VAT' }, { taxLabel: 'GST' }, [gst])).toEqual(['gst']);
    expect(edit({ taxLabel: 'GST' }, { taxLabel: 'VAT' }, [gst])).toEqual(['gst']);
    expect(edit({ taxLabel: 'PST' }, { taxLabel: 'VAT' }, [gst])).toEqual([]);
  });
});

describe('touchedFilings: rows an import, a Backup or Sync can bring', () => {
  const amount = { amount: m(900) };
  const payment = { kind: 'loan-payment' } as const;

  it('leaves out an Entry whose Book is missing or of an unknown kind', () => {
    for (const id of [bookId('gone'), odd.id]) {
      expect(guard({ after: [row({ bookId: id })], filings: [year] })).toBeNull();
    }
  });

  it('covers a Loan Payment that carries tax, with its tax counting as 0', () => {
    expect(edit(amount, payment)).toEqual(['april']);
    const tax = { taxAmount: m(1), taxRate: rate('5'), taxLabel: 'VAT' };
    expect(edit(tax, payment)).toEqual([]);
  });

  it('covers a tagged Loan Payment for a filing with another label', () => {
    const gst = filing('gst', '2026-04-01', '2026-04-30', { taxLabel: 'GST' });
    expect(edit(amount, { ...payment, taxLabel: 'VAT' }, [gst])).toEqual(['gst']);
  });

  it('leaves out a Posted Entry with no Category', () => {
    expect(guard({ after: [row({ categoryId: null })], filings: [year] })).toBeNull();
    expect(guard({ after: [row({ categoryId: categoryId('gone') })], filings: [year] })).toBeNull();
  });

  it('is not touched by a filing that ends before it starts', () => {
    const back = filing('back', '2026-04-30', '2026-04-01');
    expect(guard({ after: [row()], filings: [back] })).toBeNull();
  });

  it('gives two identical filings', () => {
    const twin = { ...april, id: 'twin' as TaxFilingId };
    expect(touched({ after: [row()], filings: [april, twin] })).toEqual(['april', 'twin']);
  });

  it('is not touched by a filing for Home', () => {
    const forHome = filing('home', '2026-04-01', '2026-04-30', { bookId: home.id });
    expect(guard({ after: [row({ bookId: home.id })], filings: [forHome] })).toBeNull();
    expect(guard({ after: [row()], filings: [forHome] })).toBeNull();
  });

  it('is not touched by a filing whose Book is missing', () => {
    const lost = filing('lost', '2026-04-01', '2026-04-30', { bookId: bookId('gone') });
    expect(guard({ after: [row({ bookId: bookId('gone') })], filings: [lost] })).toBeNull();
    expect(guard({ after: [row()], filings: [lost] })).toBeNull();
  });
});

describe('touchedFilings: what it counts', () => {
  const second = { id: 'e2' as EntryId, occurredOn: day('2026-05-10') };

  it('counts each covered Entry once and names each touched filing once', () => {
    const rows = [row(), row(second), row({ id: 'e3' as EntryId, status: 'skipped' })];
    const out = row({ id: 'e4' as EntryId, occurredOn: day('2027-04-10') });
    const result = guard({ before: [...rows, out], filings: [april, may, year] });
    expect(result?.entries).toBe(2);
    expect(result?.filings.map((f) => f.id)).toEqual(['april', 'may', 'year']);
  });

  it('counts an edited Entry and a repeated row once', () => {
    const write = { before: [row(), row()], after: [row({ occurredOn: day('2026-05-10') })] };
    expect(guard(write)?.entries).toBe(1);
  });

  it('does not count an Entry whose compared values stay', () => {
    const changed = row({ ...second, amount: m(1) });
    const write = { before: [row(), row(second)], after: [row({ title: 'x' }), changed] };
    expect(guard(write)?.entries).toBe(1);
    expect(touched(write)).toEqual(['may']);
  });

  it('is null with no filing on record', () => {
    expect(guard({ after: [row()], filings: [] })).toBeNull();
  });
});

describe('touchedFilings: a Loan Payment with interest', () => {
  /** A Borrowed payment of 880.00 with 46.67 interest, its Category an expense. */
  const payment: Partial<Entry> = {
    kind: 'loan-payment',
    amount: m(88000),
    loanInterestAmount: m(4667),
    categoryId: categoryId('supplies'),
    taxRate: null,
    taxAmount: null,
    taxLabel: null,
  };
  const plain: Partial<Entry> = { ...payment, loanInterestAmount: null };
  /** Without interest a payment into or out of an Account has no Category (ADR 0036). */
  const bare: Partial<Entry> = { ...plain, categoryId: null };

  it.each<[string, Partial<Entry>, Partial<Entry>]>([
    ['added', bare, payment],
    ['added where the whole amount counted', plain, payment],
    ['changed', payment, { ...payment, loanInterestAmount: m(4000) }],
    ['removed', payment, bare],
  ])('asks when interest is %s', (_name, from, to) => {
    expect(edit(to, from)).toEqual(['april']);
  });

  it.each<[string, Write]>([
    ['new or restored', { after: [row(payment)] }],
    ['deleted', { before: [row(payment)] }],
  ])('asks when a payment with interest is %s', (_name, write) => {
    expect(touched(write)).toEqual(['april']);
  });

  it.each<[string, Partial<Entry>]>([
    ['date', { occurredOn: day('2026-05-10') }],
    ['currency', { currency: EUR }],
    ['Book', { bookId: studio.id }],
    ['direction', { direction: 'inflow' }],
  ])('asks when the %s changes', (_name, change) => {
    expect(edit(change, payment)).toContain('april');
  });

  it('does not ask when only the full amount changes', () => {
    expect(edit({ amount: m(90000) }, payment)).toEqual([]);
  });

  it.each<[string, Partial<Entry>]>([
    ['interest Category within its Kind', { categoryId: categoryId('office') }],
    ['title', { title: 'Van loan' }],
    ['note', { note: 'statement 3' }],
  ])('does not ask when only the %s changes', (_name, change) => {
    expect(edit(change, payment, [year])).toEqual([]);
  });

  it.each<[string, Partial<Entry>]>([
    ['amount', { amount: m(90000) }],
    ['date', { occurredOn: day('2026-05-10') }],
    ['currency', { currency: EUR }],
    ['Book', { bookId: studio.id }],
    ['direction', { direction: 'inflow' }],
  ])('does not ask for a payment without interest when the %s changes', (_name, change) => {
    expect(edit(change, bare, [year])).toEqual([]);
  });
});
