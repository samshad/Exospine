import { describe, expect, it } from 'vitest';

import {
  accountYearFileName,
  bookFilePart,
  categoryReportFileName,
  compareFileParts,
  customReportFileName,
  cycleOf,
  fileNamePart,
  HOME_BOOK_ID,
  ledgerFileName,
  periodFilePart,
  periodOf,
  quarterOf,
  weekOf,
  safeFileName,
  summaryFileName,
  taxReportFileName,
  type Book,
  type BookId,
  type BookScope,
  type CurrencyCode,
} from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';
import { biz } from '../../entries/__tests__/transfer-fixtures';

const shop: Book = biz('shop', { name: 'My Shop & Co.' });
const books = [shop];
const all: BookScope = { kind: 'all' };
const march = day('2026-03-15');

describe('fileNamePart', () => {
  it('lower-cases and turns runs of other characters into one dash', () => {
    expect(fileNamePart('My  Shop & Co.')).toBe('my-shop-co');
  });
  it('strips Windows-forbidden characters', () => {
    expect(fileNamePart('a/b:c*?')).toBe('a-b-c');
    expect(fileNamePart('x\\y"z<w>v|u')).toBe('x-y-z-w-v-u');
  });
  it('cuts a 60-character name at 40', () => {
    expect(fileNamePart('a'.repeat(60))).toBe('a'.repeat(40));
  });
  it('drops accents on Latin letters', () => {
    expect(fileNamePart('Épicerie Fine')).toBe('epicerie-fine');
  });
  it('keeps other scripts readable and distinct', () => {
    const a = fileNamePart('ব্যবসা');
    const b = fileNamePart('বাড়ি খরচ');
    expect(a).not.toBe('item');
    expect(b).not.toBe('item');
    expect(a).not.toBe(b);
    expect(a).toContain('ব্যবসা');
  });
  it('never splits a surrogate pair or leaves a trailing dash when cutting', () => {
    expect(fileNamePart('😀'.repeat(3) + 'a'.repeat(50))).toBe('a'.repeat(40));
    expect(fileNamePart('a'.repeat(39) + ' b')).toBe('a'.repeat(39));
    expect(Array.from(fileNamePart('字'.repeat(60)))).toHaveLength(40);
  });
  it('reads item when nothing is left', () => {
    expect(fileNamePart('***')).toBe('item');
    expect(fileNamePart('')).toBe('item');
  });
});

describe('periodFilePart', () => {
  it('names each period kind', () => {
    expect(periodFilePart(periodOf('month', march))).toBe('2026-03');
    expect(periodFilePart(periodOf('year', march))).toBe('2026');
    expect(periodFilePart(periodOf('all-time', march))).toBe('all-time');
    expect(periodFilePart(cycleOf(day('2026-04-02'), 25))).toBe('2026-03-25_to_2026-04-24');
  });
  it('names a quarter and a week', () => {
    expect(periodFilePart(quarterOf(day('2026-08-09')))).toBe('2026-Q3');
    expect(periodFilePart(quarterOf(day('2026-01-01')))).toBe('2026-Q1');
    expect(periodFilePart(weekOf(day('2026-12-20'), 0))).toBe('2026-12-20_to_2026-12-26');
  });
});

describe('bookFilePart', () => {
  it('names each Book form', () => {
    expect(bookFilePart(all, books)).toBe('all-books');
    expect(bookFilePart({ kind: 'one', bookId: HOME_BOOK_ID }, books)).toBe('home');
    expect(bookFilePart({ kind: 'all-except', bookId: HOME_BOOK_ID }, books)).toBe('business');
    expect(bookFilePart({ kind: 'one', bookId: shop.id }, books)).toBe('my-shop-co');
    expect(bookFilePart({ kind: 'all-except', bookId: shop.id }, books)).toBe(
      'all-except-my-shop-co',
    );
    expect(bookFilePart({ kind: 'one', bookId: 'gone' as BookId }, books)).toBe('item');
  });
});

describe('report file names', () => {
  it('names the Monthly Ledger by Book and by Account', () => {
    expect(ledgerFileName(march, { scope: all, books })).toBe(
      'Monthly-Ledger_2026-03_all-books.csv',
    );
    expect(
      ledgerFileName(march, { scope: { kind: 'all-except', bookId: HOME_BOOK_ID }, books }),
    ).toBe('Monthly-Ledger_2026-03_business.csv');
    expect(ledgerFileName(march, { accountName: 'Daily Chequing' })).toBe(
      'Monthly-Ledger_2026-03_daily-chequing.csv',
    );
  });
  it('names Summary, with _filtered when chips narrow it', () => {
    expect(summaryFileName(periodOf('month', march), all, books, false)).toBe(
      'Summary_2026-03_all-books.csv',
    );
    expect(summaryFileName(periodOf('month', march), all, books, true)).toBe(
      'Summary_2026-03_all-books_filtered.csv',
    );
    expect(summaryFileName(cycleOf(day('2026-04-02'), 25), all, books, false)).toBe(
      'Summary_2026-03-25_to_2026-04-24_all-books.csv',
    );
    expect(summaryFileName(periodOf('all-time', march), all, books, false)).toBe(
      'Summary_all-time_all-books.csv',
    );
  });
  it('names Account Year', () => {
    expect(accountYearFileName('Daily Chequing', 2026)).toBe(
      'Account-Year-Ledger-daily-chequing_2026.csv',
    );
  });
  it('names the Category report, with the currency only when picked', () => {
    expect(categoryReportFileName('expense', march, all, books, null)).toBe(
      'Category-Report-Spending_2026-03_all-books.csv',
    );
    expect(categoryReportFileName('income', march, all, books, 'CAD' as CurrencyCode)).toBe(
      'Category-Report-Income_2026-03_all-books_CAD.csv',
    );
  });
  it('cuts a long stem to 120 characters before .csv', () => {
    const name = safeFileName('x'.repeat(300));
    expect(name).toBe(`${'x'.repeat(120)}.csv`);
  });
  it('keeps a 60-character Account name at 40 in the file name', () => {
    expect(ledgerFileName(march, { accountName: 'b'.repeat(60) })).toBe(
      `Monthly-Ledger_2026-03_${'b'.repeat(40)}.csv`,
    );
  });
});

describe('bookFilePart for Custom Report picks', () => {
  const studio = biz('studio', { name: 'Design Studio' });
  it('says all-books for none and joins the picks with +', () => {
    expect(bookFilePart([], [studio])).toBe('all-books');
    expect(bookFilePart(['home'], [studio])).toBe('home');
    expect(bookFilePart(['business'], [studio])).toBe('business');
    expect(bookFilePart(['home', studio.id], [studio])).toBe('home+design-studio');
    expect(bookFilePart([studio.id, 'business'], [studio])).toBe('design-studio+business');
  });
});

describe('customReportFileName', () => {
  const resolved = quarterOf(day('2026-08-10'));
  const period = { kind: 'fixed', period: resolved } as const;
  const studio = biz('studio', { name: 'Design Studio' });
  const base = {
    name: null,
    period,
    resolved,
    books: [],
    bookList: [studio],
    view: 'list',
  } as const;

  it('names an unsaved report by period, books and view', () => {
    expect(customReportFileName(base)).toBe('Custom-Report_2026-Q3_all-books_list.csv');
    expect(customReportFileName({ ...base, name: '' })).toBe(
      'Custom-Report_2026-Q3_all-books_list.csv',
    );
  });

  it('writes deleted-book for a picked Business Book that no longer exists', () => {
    expect(
      customReportFileName({ ...base, name: 'Clinic', books: ['home', 'gone' as BookId] }),
    ).toBe('Custom-Report_clinic_2026-Q3_home+deleted-book_list.csv');
  });

  it('adds the saved name and the picked books', () => {
    expect(customReportFileName({ ...base, name: 'Client X!', books: ['home', studio.id] })).toBe(
      'Custom-Report_client-x_2026-Q3_home+design-studio_list.csv',
    );
  });

  it('writes a week, a cycle and a year to date as their dates', () => {
    const week = weekOf(day('2026-08-10'), 1);
    expect(customReportFileName({ ...base, resolved: week, view: 'trend' })).toBe(
      `Custom-Report_${periodFilePart(week)}_all-books_trend.csv`,
    );
    const cycle = cycleOf(day('2026-08-10'), 5);
    expect(customReportFileName({ ...base, resolved: cycle })).toBe(
      `Custom-Report_${periodFilePart(cycle)}_all-books_list.csv`,
    );
    const ytd = { kind: 'custom', from: day('2026-01-01'), to: day('2026-08-10') } as const;
    expect(customReportFileName({ ...base, resolved: ytd })).toBe(
      'Custom-Report_2026-01-01_to_2026-08-10_all-books_list.csv',
    );
  });

  it('cuts a 200-character name and never doubles an underscore', () => {
    const name = customReportFileName({ ...base, name: 'z'.repeat(200) });
    expect(name).toBe(`Custom-Report_${'z'.repeat(40)}_2026-Q3_all-books_list.csv`);
    expect(name).not.toContain('__');
    expect(customReportFileName({ ...base, name: '  !! ' })).not.toContain('__');
  });

  describe('Compare', () => {
    const q1 = quarterOf(day('2026-02-10'));
    const lastQ1 = quarterOf(day('2025-02-10'));

    it('writes A-vs-B in the period part for Period vs period, with the filter books', () => {
      expect(
        customReportFileName({
          ...base,
          name: 'Groceries',
          resolved: q1,
          books: ['home'],
          view: 'compare',
          compare: { kind: 'periods', a: q1, b: lastQ1 },
        }),
      ).toBe('Custom-Report_groceries_2026-Q1-vs-2025-Q1_home_compare.csv');
    });

    it('writes each side as periodFilePart writes it', () => {
      const week = weekOf(day('2026-08-10'), 1);
      expect(
        customReportFileName({
          ...base,
          view: 'compare',
          compare: { kind: 'periods', a: week, b: periodOf('all-time', march) },
        }),
      ).toBe(`Custom-Report_${periodFilePart(week)}-vs-all-time_all-books_compare.csv`);
    });

    it('writes A-vs-B in the books part for Book vs Book, with the filter period', () => {
      expect(
        customReportFileName({
          ...base,
          view: 'compare',
          compare: { kind: 'books', a: 'business', b: 'home' },
        }),
      ).toBe('Custom-Report_2026-Q3_business-vs-home_compare.csv');
      expect(
        customReportFileName({
          ...base,
          view: 'compare',
          compare: { kind: 'books', a: studio.id, b: 'gone' as BookId },
        }),
      ).toBe('Custom-Report_2026-Q3_design-studio-vs-deleted-book_compare.csv');
    });

    it('keeps the filter books joined with + beside a period Compare', () => {
      expect(
        customReportFileName({
          ...base,
          books: ['home', studio.id],
          view: 'compare',
          compare: { kind: 'periods', a: q1, b: lastQ1 },
        }),
      ).toBe('Custom-Report_2026-Q1-vs-2025-Q1_home+design-studio_compare.csv');
    });

    it('cuts a 200-character name with a Compare part to 120', () => {
      const long = biz('long', { name: 'b'.repeat(60) });
      const other = biz('other', { name: 'c'.repeat(60) });
      const file = customReportFileName({
        ...base,
        name: 'z'.repeat(200),
        bookList: [long, other],
        view: 'compare',
        compare: { kind: 'books', a: long.id, b: other.id },
      });
      expect(file).toBe(
        `${`Custom-Report_${'z'.repeat(40)}_2026-Q3_${'b'.repeat(40)}-vs-${'c'.repeat(40)}_compare`.slice(0, 120)}.csv`,
      );
      expect(file.length).toBe(124);
    });

    it('is the same file as a call without compare when none is given', () => {
      expect(customReportFileName({ ...base, view: 'compare' })).toBe(
        'Custom-Report_2026-Q3_all-books_compare.csv',
      );
    });
  });
});

describe('taxReportFileName', () => {
  const q3 = quarterOf(day('2026-08-10'));
  const studio = biz('studio', { name: 'Design Studio' });

  it('names the Figures and Entries files by period and Book', () => {
    expect(taxReportFileName('figures', q3, 'all', [studio], false)).toBe(
      'Tax-Report_2026-Q3_all-books.csv',
    );
    expect(taxReportFileName('entries', q3, 'all', [studio], false)).toBe(
      'Tax-Report-Entries_2026-Q3_all-books.csv',
    );
    expect(taxReportFileName('figures', periodOf('month', march), 'home', [studio], false)).toBe(
      'Tax-Report_2026-03_home.csv',
    );
    expect(taxReportFileName('figures', q3, 'business', [studio], false)).toBe(
      'Tax-Report_2026-Q3_business.csv',
    );
    expect(taxReportFileName('entries', q3, studio.id, [studio], false)).toBe(
      'Tax-Report-Entries_2026-Q3_design-studio.csv',
    );
  });

  it('adds _filtered when extra filters are on', () => {
    expect(taxReportFileName('figures', q3, 'all', [studio], true)).toBe(
      'Tax-Report_2026-Q3_all-books_filtered.csv',
    );
    expect(taxReportFileName('entries', q3, studio.id, [studio], true)).toBe(
      'Tax-Report-Entries_2026-Q3_design-studio_filtered.csv',
    );
  });
});

describe('compareFileParts', () => {
  const q1 = quarterOf(day('2026-02-10'));
  const studio = biz('studio', { name: 'Design Studio' });

  it('writes the two periods as the file name writes them', () => {
    expect(
      compareFileParts({ kind: 'periods', a: q1, b: quarterOf(day('2025-02-10')) }, [studio]),
    ).toEqual({ a: '2026-Q1', b: '2025-Q1' });
  });
  it('writes the two Books as the file name writes them', () => {
    expect(compareFileParts({ kind: 'books', a: studio.id, b: 'home' }, [studio])).toEqual({
      a: 'design-studio',
      b: 'home',
    });
  });
});
