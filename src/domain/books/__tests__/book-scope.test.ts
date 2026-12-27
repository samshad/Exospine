import { describe, expect, it } from 'vitest';
import { HOME_BOOK_ID, type Book, type BookId } from '../book';
import {
  hasActiveBusinessBook,
  hasBusinessBook,
  isBookScope,
  isInBookScope,
  viewedBookOf,
  type BookScope,
} from '../book-scope';

const shop = 'shop' as BookId;
const other = 'other' as BookId;

function book(id: string, over: Partial<Book> = {}): Book {
  return {
    id: id as BookId,
    name: id,
    kind: 'business',
    colour: null,
    icon: null,
    sortOrder: 0,
    isDefault: false,
    isArchived: false,
    ...over,
  };
}

describe('hasBusinessBook', () => {
  it('is false with none, true with one archived or one active', () => {
    expect(hasBusinessBook([])).toBe(false);
    expect(hasBusinessBook([book('home', { kind: 'personal' })])).toBe(false);
    expect(hasBusinessBook([book('a', { isArchived: true })])).toBe(true);
    expect(hasBusinessBook([book('a')])).toBe(true);
  });
});

describe('isInBookScope', () => {
  const all: BookScope = { kind: 'all' };
  const one: BookScope = { kind: 'one', bookId: shop };
  const except: BookScope = { kind: 'all-except', bookId: shop };

  it('all Books includes everything', () => {
    expect(isInBookScope(shop, all)).toBe(true);
    expect(isInBookScope(null, all)).toBe(true);
  });
  it('one Book includes only that Book', () => {
    expect(isInBookScope(shop, one)).toBe(true);
    expect(isInBookScope(other, one)).toBe(false);
  });
  it('all-except excludes only that Book', () => {
    expect(isInBookScope(shop, except)).toBe(false);
    expect(isInBookScope(other, except)).toBe(true);
  });
  it('an Entry with no Book is in scope wherever Home is', () => {
    const homeOne: BookScope = { kind: 'one', bookId: HOME_BOOK_ID };
    const homeExcept: BookScope = { kind: 'all-except', bookId: HOME_BOOK_ID };
    expect(isInBookScope(undefined, homeOne)).toBe(true);
    expect(isInBookScope(null, homeExcept)).toBe(false);
    expect(isInBookScope(null, one)).toBe(false);
    expect(isInBookScope(null, except)).toBe(true);
  });
});

describe('hasActiveBusinessBook', () => {
  it('is true with an active business Book', () => {
    expect(hasActiveBusinessBook([book('home', { kind: 'personal' }), book('a')])).toBe(true);
  });
  it('ignores archived, personal and unknown Books', () => {
    const books = [
      book('a', { isArchived: true }),
      book('home', { kind: 'personal' }),
      book('u', { kind: 'unknown' }),
    ];
    expect(hasActiveBusinessBook(books)).toBe(false);
    expect(hasActiveBusinessBook([])).toBe(false);
  });
});

describe('viewedBookOf', () => {
  const home = book('home', { kind: 'personal' });
  const exceptHome: BookScope = { kind: 'all-except', bookId: HOME_BOOK_ID };

  it('all Books views no one Book', () => {
    expect(viewedBookOf({ kind: 'all' }, [home, book('shop')])).toBeUndefined();
  });
  it('one Book views that Book, or none when it is absent', () => {
    const shopBook = book('shop');
    expect(viewedBookOf({ kind: 'one', bookId: shop }, [home, shopBook])).toBe(shopBook);
    expect(viewedBookOf({ kind: 'one', bookId: other }, [home, shopBook])).toBeUndefined();
  });
  it('all-except-Home views the only active Business Book', () => {
    const shopBook = book('shop');
    expect(viewedBookOf(exceptHome, [home, shopBook])).toBe(shopBook);
  });
  it('all-except-Home with two active Business Books views none', () => {
    expect(viewedBookOf(exceptHome, [home, book('shop'), book('other')])).toBeUndefined();
  });
  it('all-except-Home ignores an archived Business Book', () => {
    const shopBook = book('shop');
    expect(viewedBookOf(exceptHome, [home, shopBook, book('other', { isArchived: true })])).toBe(
      shopBook,
    );
    expect(viewedBookOf(exceptHome, [home, book('other', { isArchived: true })])).toBeUndefined();
  });
  it('any other all-except views none', () => {
    expect(
      viewedBookOf({ kind: 'all-except', bookId: shop }, [home, book('shop')]),
    ).toBeUndefined();
  });
});

describe('isBookScope', () => {
  it('takes each Book scope kind', () => {
    expect(isBookScope({ kind: 'all' })).toBe(true);
    expect(isBookScope({ kind: 'one', bookId: shop })).toBe(true);
    expect(isBookScope({ kind: 'all-except', bookId: HOME_BOOK_ID })).toBe(true);
  });
  it('refuses junk', () => {
    for (const junk of [null, undefined, 'all', 3, [], {}, { kind: 'none' }, { kind: 'one' }]) {
      expect(isBookScope(junk)).toBe(false);
    }
    expect(isBookScope({ kind: 'one', bookId: 7 })).toBe(false);
    expect(isBookScope({ kind: 'all-except', bookId: '' })).toBe(false);
  });
});
