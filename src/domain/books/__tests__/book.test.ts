import { describe, expect, it } from 'vitest';
import {
  BOOK_KINDS,
  bookForNewEntry,
  bookKindOf,
  bookOrHome,
  HOME_BOOK_ID,
  isActiveBook,
  isBookRefused,
  parseBookId,
  type Book,
  type BookId,
} from '../book';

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

describe('BOOK_KINDS', () => {
  it('lists every Book Kind', () => {
    expect(BOOK_KINDS).toEqual(['personal', 'business', 'unknown']);
  });
});

describe('bookOrHome', () => {
  it('uses the fixed id home', () => {
    expect(HOME_BOOK_ID).toBe('home');
  });
  it('reads a missing Book as Home', () => {
    expect(bookOrHome(null)).toBe(HOME_BOOK_ID);
    expect(bookOrHome(undefined)).toBe(HOME_BOOK_ID);
  });
  it('keeps a given Book', () => {
    expect(bookOrHome('shop' as BookId)).toBe('shop');
  });
});

describe('isActiveBook', () => {
  it('is false for a missing or archived Book', () => {
    expect(isActiveBook(undefined)).toBe(false);
    expect(isActiveBook(book('a', { isArchived: true }))).toBe(false);
  });
  it('is true for a live Book', () => {
    expect(isActiveBook(book('a'))).toBe(true);
  });
});

describe('isBookRefused', () => {
  const books = [
    book('open'),
    book('old', { isArchived: true }),
    book('older', { isArchived: true }),
  ];
  const refused = (id: string, stored: string | null) =>
    isBookRefused(id as BookId, books, stored as BookId | null);

  it('refuses an archived Book for a new row', () => {
    expect(refused('old', null)).toBe(true);
  });
  it('keeps the archived Book the saved row already has, and no other', () => {
    expect(refused('old', 'old')).toBe(false);
    expect(refused('older', 'old')).toBe(true);
  });
  it('takes an active Book, and leaves an unknown one to the caller', () => {
    expect(refused('open', null)).toBe(false);
    expect(refused('gone', null)).toBe(false);
  });
});

describe('bookForNewEntry', () => {
  it('prefers the Account default Book when active', () => {
    expect(bookForNewEntry({ accountDefaultBook: book('a'), viewedBook: book('b') })).toBe('a');
  });
  it('falls to the viewed Book when the default is archived', () => {
    const accountDefaultBook = book('a', { isArchived: true });
    expect(bookForNewEntry({ accountDefaultBook, viewedBook: book('b') })).toBe('b');
  });
  it('falls to the viewed Book when there is no default', () => {
    expect(bookForNewEntry({ accountDefaultBook: undefined, viewedBook: book('b') })).toBe('b');
  });
  it('falls to Home when neither is active', () => {
    const viewedBook = book('b', { isArchived: true });
    expect(bookForNewEntry({ accountDefaultBook: undefined, viewedBook })).toBe(HOME_BOOK_ID);
    expect(bookForNewEntry({ accountDefaultBook: undefined, viewedBook: undefined })).toBe('home');
  });
});

describe('parseBookId', () => {
  it('accepts a non-empty id and keeps it as it is', () => {
    expect(parseBookId('home')).toEqual({ ok: true, value: 'home' });
    expect(parseBookId('b-42')).toEqual({ ok: true, value: 'b-42' });
  });

  it.each(['', ' ', ' home', 'home ', '\thome'])('rejects %j', (raw) => {
    expect(parseBookId(raw)).toEqual({ ok: false, error: 'invalid-book-id' });
  });
});

describe('bookKindOf', () => {
  it('gives the kind of a known Book and null for an unknown one', () => {
    const kindOf = bookKindOf([book('home', { kind: 'personal' }), book('shop')]);
    expect(kindOf('home' as BookId)).toBe('personal');
    expect(kindOf('shop' as BookId)).toBe('business');
    expect(kindOf('gone' as BookId)).toBeNull();
  });
});
