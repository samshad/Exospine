import { describe, expect, it } from 'vitest';

import { HOME_BOOK_ID, type BookId } from '../../books/book';
import type { CivilDate } from '../../dates/civil-date';
import { formatPeriodLabel } from '../../dates/date-display';
import { filingCovers, filingCoversBook, parseTaxFilingId } from '../tax-filing';
import { taxPeriodOf } from '../tax-period-name';
import { filing } from './tax-filing-fixture';

const shop = 'shop' as BookId;
const studio = 'studio' as BookId;

const filedOn = '2026-04-20' as CivilDate;
const forAll = filing('filing-1', '2026-01-01', '2026-03-31', { filedOn });
const forShop = filing('filing-1', '2026-01-01', '2026-03-31', { filedOn, bookId: shop });

describe('parseTaxFilingId', () => {
  it('takes non-empty trimmed ids only', () => {
    expect(parseTaxFilingId('filing-1').ok).toBe(true);
    expect(parseTaxFilingId('').ok).toBe(false);
    expect(parseTaxFilingId(' filing-1').ok).toBe(false);
  });
});

describe('filingCoversBook', () => {
  it('covers every Business Book when the filing names no Book', () => {
    expect(filingCoversBook(forAll, shop)).toBe(true);
    expect(filingCoversBook(forAll, studio)).toBe(true);
    expect(filingCoversBook(forAll, HOME_BOOK_ID)).toBe(false);
  });

  it('covers only the Book the filing names', () => {
    expect(filingCoversBook(forShop, shop)).toBe(true);
    expect(filingCoversBook(forShop, studio)).toBe(false);
  });
});

describe('filingCovers', () => {
  const covers = (date: string, bookId: BookId | null, book: BookId) =>
    filingCovers(
      filing('filing-1', '2026-01-01', '2026-03-31', { filedOn, bookId }),
      date as CivilDate,
      book,
    );

  it.each([
    ['the day before the period', '2025-12-31', false],
    ['the first day', '2026-01-01', true],
    ['the last day', '2026-03-31', true],
    ['the day after the period', '2026-04-01', false],
  ])('takes %s as %s', (_day, date, covered) => {
    expect(covers(date, null, shop)).toBe(covered);
  });

  it('takes only a Book the filing covers', () => {
    expect(covers('2026-02-01', null, studio)).toBe(true);
    expect(covers('2026-02-01', null, HOME_BOOK_ID)).toBe(false);
    expect(covers('2026-02-01', shop, shop)).toBe(true);
    expect(covers('2026-02-01', shop, studio)).toBe(false);
  });
});

describe('taxPeriodOf', () => {
  const named = (from: string, to: string) => {
    const period = taxPeriodOf(from as CivilDate, to as CivilDate);
    return [period.kind, formatPeriodLabel(period)];
  };

  it.each([
    ['2026-01-01', '2026-01-31', 'month', 'Jan 2026'],
    ['2028-02-01', '2028-02-29', 'month', 'Feb 2028'],
    ['2026-01-01', '2026-03-31', 'quarter', 'Q1 2026'],
    ['2026-10-01', '2026-12-31', 'quarter', 'Q4 2026'],
    ['2026-01-01', '2026-12-31', 'year', '2026'],
  ])('names %s to %s as that %s', (from, to, kind, label) => {
    expect(named(from, to)).toEqual([kind, label]);
  });

  it.each([
    ['2026-01-02', '2026-01-31', 'Jan 2, 2026 – Jan 31, 2026'],
    ['2026-01-01', '2026-03-30', 'Jan 1, 2026 – Mar 30, 2026'],
    ['2026-02-01', '2026-04-30', 'Feb 1, 2026 – Apr 30, 2026'],
    ['2026-12-01', '2027-01-31', 'Dec 1, 2026 – Jan 31, 2027'],
    ['2026-01-01', '2027-12-31', 'Jan 1, 2026 – Dec 31, 2027'],
  ])('keeps %s to %s as a custom Period', (from, to, label) => {
    expect(named(from, to)).toEqual(['custom', label]);
  });
});
