import { testAccount, testBook } from '@/db/testing';
import { type AccountId, type BookId, type CurrencyCode, DEFAULT_MARKS } from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  SUBTITLE_ALL_TEXT,
  SUBTITLE_NO_BOOK_TEXT,
  SUBTITLE_NO_TAX_TEXT,
  SUBTITLE_PLAIN_TEXT,
  showEntriesText,
} from '../model/custom-report-texts';
import {
  ALL_BOOKS_CHOICE,
  bookOptions,
  currencyOptions,
  hasBookSection,
  panelSubtitle,
  tickedBooks,
  withBookToggled,
} from '../model/report-panel';

const HOME = testBook({ id: 'home' as BookId, name: 'Home', kind: 'personal', sortOrder: 0 });
const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', sortOrder: 1 });
const STUDIO = testBook({ id: 'studio' as BookId, name: 'Design Studio', sortOrder: 2 });
const OLD = testBook({ id: 'old' as BookId, name: 'Old Venture', sortOrder: 3, isArchived: true });
const code = (value: string) => value as CurrencyCode;

describe('panelSubtitle', () => {
  it('names only the groups shown', () => {
    expect(panelSubtitle(true, true)).toBe(SUBTITLE_ALL_TEXT);
    expect(panelSubtitle(false, true)).toBe(SUBTITLE_NO_TAX_TEXT);
    expect(panelSubtitle(true, false)).toBe(SUBTITLE_NO_BOOK_TEXT);
    expect(panelSubtitle(false, false)).toBe(SUBTITLE_PLAIN_TEXT);
    expect(SUBTITLE_NO_TAX_TEXT).not.toContain('tax, ');
    expect(SUBTITLE_NO_BOOK_TEXT).not.toContain('book, ');
  });
});

describe('bookOptions', () => {
  const labels = (books: Parameters<typeof bookOptions>[0]) =>
    bookOptions(books).map((o) => (o.group === undefined ? o.label : `${o.group}/${o.label}`));

  it('has no Book section without a Business Book, active or archived', () => {
    expect(hasBookSection([HOME])).toBe(false);
    expect(bookOptions([HOME])).toEqual([]);
    expect(hasBookSection([HOME, OLD])).toBe(true);
  });

  it('shows only the name of exactly one Business Book', () => {
    expect(labels([HOME, SHOP])).toEqual(['All books', 'Home', 'Beta Shop']);
  });

  it('lists Business and each active Business Book, archived ones under Archived', () => {
    expect(labels([HOME, STUDIO, SHOP, OLD])).toEqual([
      'All books',
      'Home',
      'Business',
      'Beta Shop',
      'Design Studio',
      'Archived/Old Venture',
    ]);
    expect(labels([HOME, OLD])).toEqual(['All books', 'Home', 'Business', 'Archived/Old Venture']);
  });
});

describe('book picks', () => {
  const books = [HOME, SHOP, STUDIO];

  it('ticks "All books" for an empty list, and clears the list when it is tapped', () => {
    expect(tickedBooks([], books)).toEqual([ALL_BOOKS_CHOICE]);
    expect(withBookToggled(['home', STUDIO.id], books, ALL_BOOKS_CHOICE)).toEqual([]);
  });

  it('mixes Home, Business and a named Book, and unticking the last gives All books', () => {
    expect(withBookToggled(['home'], books, STUDIO.id)).toEqual(['home', STUDIO.id]);
    expect(withBookToggled(['home', 'business'], books, 'business')).toEqual(['home']);
    expect(tickedBooks(withBookToggled(['home'], books, 'home'), books)).toEqual([
      ALL_BOOKS_CHOICE,
    ]);
  });

  it('reads "business" as the one Business Book while it is the only one', () => {
    const one = [HOME, SHOP];
    expect(tickedBooks(['business'], one)).toEqual([SHOP.id]);
    expect(withBookToggled(['business'], one, SHOP.id)).toEqual([]);
  });
});

describe('currencyOptions', () => {
  const cad = testAccount({ id: 'a-cad' as AccountId, currency: code('CAD') });
  const usd = testAccount({ id: 'a-usd' as AccountId, currency: code('USD') });
  const inUse = [code('CAD'), code('EUR'), code('USD')];

  it('lists every currency in use with no "All" row, and nothing greyed without Accounts', () => {
    const options = currencyOptions(inUse, { accountIds: [], currencies: [] }, [cad, usd]);
    expect(options.map((o) => o.label)).toEqual(['CAD', 'EUR', 'USD']);
    expect(options.every((o) => o.disabled !== true)).toBe(true);
  });

  it('greys a currency none of the chosen Accounts uses, with its reason', () => {
    const options = currencyOptions(inUse, { accountIds: [cad.id], currencies: [] }, [cad, usd]);
    expect(options.map((o) => o.disabled === true)).toEqual([false, true, true]);
    expect(options[2]?.note).toBe('None of the chosen accounts use USD');
  });

  it('keeps a chosen currency no Entry uses now, so it can be unticked', () => {
    const options = currencyOptions([code('CAD')], { accountIds: [], currencies: [code('JPY')] }, [
      cad,
    ]);
    expect(options.map((o) => o.label)).toEqual(['CAD', 'JPY']);
  });
});

describe('showEntriesText', () => {
  it('reads each form of the sheet button, with the marks', () => {
    expect(showEntriesText(null, DEFAULT_MARKS)).toBe('Show results');
    expect(showEntriesText(0, DEFAULT_MARKS)).toBe('No entries match');
    expect(showEntriesText(1, DEFAULT_MARKS)).toBe('Show 1 entry');
    expect(showEntriesText(12, DEFAULT_MARKS)).toBe('Show 12 entries');
    expect(showEntriesText(1234, { decimal: ',', thousands: '.' })).toBe('Show 1.234 entries');
  });
});
