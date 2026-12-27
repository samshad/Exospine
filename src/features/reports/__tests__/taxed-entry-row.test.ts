import { testEntry } from '@/db/testing/entry-fixture';
import {
  type Book,
  type BookId,
  type CivilDate,
  currencyInfoFor,
  DEFAULT_FORMATTING_SETTINGS,
  type Entry,
  HOME_BOOK_ID,
  type MinorUnits,
  resolveNumberMarks,
  signedEntryTax,
  taxSideOf,
  type TaxRate,
} from '@/domain';
import { moneyText } from '@/test/money-text';
import { describe, expect, it } from 'vitest';

import { taxSideText } from '../model/custom-report-texts';
import { taxedCountText, taxedEntryRow, type TaxedEntryFacts } from '../model/taxed-entry-row';

const BIZ: Book = {
  id: 'biz' as BookId,
  name: 'Studio',
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 1,
  isDefault: false,
  isArchived: true,
};

const COMMA = {
  ...DEFAULT_FORMATTING_SETTINGS,
  customNumberFormat: true,
  thousandsSeparator: '.',
  decimalSeparator: ',',
};

const taxed = (overrides: Partial<Entry> = {}): Entry =>
  testEntry({
    title: 'Paint',
    bookId: BIZ.id,
    occurredOn: '2026-12-05' as CivilDate,
    amount: 11300 as MinorUnits,
    taxLabel: 'HST',
    taxRate: 13000 as TaxRate,
    taxAmount: 1300 as MinorUnits,
    ...overrides,
  });

const facts = (
  overrides: Partial<TaxedEntryFacts> = {},
  settings = DEFAULT_FORMATTING_SETTINGS,
): TaxedEntryFacts => ({
  categoryName: 'Supplies',
  categoryKind: 'expense',
  refundBadge: null,
  names: {
    categories: [],
    accounts: [],
    books: [BIZ],
    marks: resolveNumberMarks(settings),
    groupBy: 'main-category',
  },
  settings,
  findCurrency: currencyInfoFor,
  ...overrides,
});

const row = (
  entry: Partial<Entry> = {},
  more: Partial<TaxedEntryFacts> = {},
  settings = DEFAULT_FORMATTING_SETTINGS,
) => taxedEntryRow(taxed(entry), facts(more, settings));

describe('taxedEntryRow', () => {
  it('names the title, date, Book, tax and figures', () => {
    expect(row()).toEqual({
      id: 'entry-1',
      title: 'Paint',
      date: 'Dec 5, 2026',
      book: 'Studio',
      taxBadge: 'HST 13%',
      refundBadge: null,
      preTax: '$100.00 CAD',
      taxWord: 'Tax paid',
      tax: '$13.00 CAD',
    });
  });

  // BIZ is archived: it still makes the Book worth naming.
  it('names Home too beside an archived Business Book', () => {
    expect(row({ bookId: HOME_BOOK_ID }).book).toBe('Home');
  });

  it('names no Book when there is only Home', () => {
    const home: Book = { ...BIZ, id: HOME_BOOK_ID, name: 'Home', kind: 'personal' };
    const names = { ...facts().names, books: [home] };
    expect(row({ bookId: HOME_BOOK_ID }, { names }).book).toBeNull();
  });

  it('takes the Category name when the Entry has no title', () => {
    expect(row({ title: '' }).title).toBe('Supplies');
  });

  it.each([
    ['no label', { taxLabel: null }, 'Tax 13%'],
    ['an empty label', { taxLabel: '' }, 'Tax 13%'],
    ['typed tax with no rate', { taxLabel: null, taxRate: null }, 'Tax'],
  ])('badges %s', (_name, entry, badge) => {
    expect(row(entry).taxBadge).toBe(badge);
  });

  it('writes the rate and amounts with the person\u2019s marks', () => {
    const result = row(
      { taxRate: 9975 as TaxRate, amount: 123456700 as MinorUnits, taxAmount: 0 as MinorUnits },
      {},
      COMMA,
    );
    expect(result.taxBadge).toBe('HST 9,975%');
    expect(result.preTax).toBe('$1.234.567,00 CAD');
    expect(result.tax).toBe('$0,00 CAD');
  });

  it('says "Tax collected" on income', () => {
    expect(row({ direction: 'inflow' }, { categoryKind: 'income' }).taxWord).toBe('Tax collected');
  });

  it.each([
    ['purchase', 'expense', 'inflow', 'Purchase refund', 'Tax paid'],
    ['sales', 'income', 'outflow', 'Sales refund', 'Tax collected'],
  ] as const)('puts a minus on both figures of a %s refund', (_n, kind, direction, badge, word) => {
    const result = row({ direction }, { categoryKind: kind, refundBadge: badge });
    expect(result).toMatchObject({
      refundBadge: badge,
      taxWord: word,
      preTax: moneyText('\u2212$100.00 CAD'),
      tax: moneyText('\u2212$13.00 CAD'),
    });
  });

  it('takes the tax word and the signed tax from the one tax-side rule', () => {
    const entry = taxed({ direction: 'inflow' });
    const result = taxedEntryRow(entry, facts({ refundBadge: 'Purchase refund' }));
    expect(result.taxWord).toBe(taxSideText(taxSideOf('expense')));
    expect(signedEntryTax(entry, 'expense')).toBe(-1300);
    expect(result.tax).toBe(moneyText('\u2212$13.00 CAD'));
  });

  it('leaves "Pre-tax" out when the tax is above the amount, and shows the stored tax', () => {
    const result = row({ amount: 1000 as MinorUnits });
    expect(result.preTax).toBeNull();
    expect(result.tax).toBe('$13.00 CAD');
  });

  it('shows 0 tax for a rate with no tax amount, with no minus on a refund', () => {
    const result = row({ taxAmount: null }, { refundBadge: 'Purchase refund' });
    expect(result.preTax).toBe(moneyText('\u2212$113.00 CAD'));
    expect(result.tax).toBe('$0.00 CAD');
  });
});

describe('taxedCountText', () => {
  it.each([
    [1, '1 entry'],
    [3, '3 entries'],
    [1200, '1,200 entries'],
  ])('counts %i', (n, text) => {
    expect(taxedCountText(n, resolveNumberMarks(DEFAULT_FORMATTING_SETTINGS))).toBe(text);
  });

  it('groups thousands with the person\u2019s separator', () => {
    expect(taxedCountText(1200, resolveNumberMarks(COMMA))).toBe('1.200 entries');
  });
});
