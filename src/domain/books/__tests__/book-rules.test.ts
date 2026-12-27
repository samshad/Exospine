import { describe, expect, it } from 'vitest';
import type { AccountId } from '../../accounts/account';
import { makeAccount } from '../../accounts/__tests__/fixtures';
import { HOME_BOOK_ID, type Book, type BookId } from '../book';
import { accountsClearedByArchive, checkBookArchive } from '../book-archive';
import { checkBookDelete } from '../book-guards';
import { isBookPickerShown, pickableBooks } from '../book-picker';
import { newBusinessBook, validateBook } from '../book-rules';
import { businessChoices, isScopeOffered } from '../book-switcher';

function book(id: string, over: Partial<Book> = {}): Book {
  return {
    id: id as BookId,
    name: id,
    kind: 'business',
    colour: null,
    icon: null,
    sortOrder: 1,
    isDefault: false,
    isArchived: false,
    ...over,
  };
}
const home = book('home', { name: 'Home', kind: 'personal', sortOrder: 0, isDefault: true });
const acct = (id: string, bookId: string | null) =>
  makeAccount({ id: id as AccountId, defaultBookId: bookId as BookId | null });

describe('validateBook', () => {
  const books = [home, book('a', { name: 'Shop' }), book('b', { name: 'Old', isArchived: true })];
  it('trims the name', () => {
    const r = validateBook({ name: '  Café ', colour: null }, books, null);
    expect(r.ok && r.value.name).toBe('Café');
  });
  it('requires a name', () => {
    const r = validateBook({ name: '  ', colour: null }, books, null);
    expect(!r.ok && r.error).toEqual(['name-required']);
  });
  it('clashes with Home and archived Books, ignoring case and spaces', () => {
    for (const name of [' HOME ', 'old', 'shop']) {
      const r = validateBook({ name, colour: null }, books, null);
      expect(!r.ok && r.error).toEqual(['name-taken']);
    }
  });
  it('ignores the edited Book', () => {
    expect(validateBook({ name: 'shop', colour: null }, books, 'a' as BookId).ok).toBe(true);
  });
  it.each(['Personal', ' personal ', 'PERSONAL'])(
    'refuses "%s", which an import reads as Home, for a new and a renamed Book',
    (name) => {
      for (const editingId of [null, 'a' as BookId]) {
        const r = validateBook({ name, colour: null }, books, editingId);
        expect(!r.ok && r.error).toEqual(['name-means-home']);
      }
    },
  );
  it('lets a Book already called "Personal" keep its name and change its colour', () => {
    const named = book('p', { name: 'Personal' });
    const r = validateBook({ name: 'Personal', colour: 0xff112233 }, [...books, named], named.id);
    expect(r.ok && r.value).toEqual({ name: 'Personal', colour: 0xff112233 });
  });
  it('rejects a non-opaque colour', () => {
    const r = validateBook({ name: 'X', colour: 5 }, books, null);
    expect(!r.ok && r.error).toEqual(['colour-invalid']);
  });
});

describe('newBusinessBook', () => {
  it('is Business, not default, not archived, after every Book', () => {
    const b = newBusinessBook({ id: 'n' as BookId, name: 'N', colour: null }, [
      home,
      book('a', { sortOrder: 7 }),
    ]);
    expect(b).toMatchObject({ kind: 'business', isDefault: false, isArchived: false, icon: null });
    expect(b.sortOrder).toBe(8);
  });
});

describe('archive and delete', () => {
  it('refuses Home', () => {
    const r = checkBookArchive(home);
    expect(!r.ok && r.error).toBe('home-book');
    expect(checkBookArchive(book('a')).ok).toBe(true);
  });
  it('lists exactly the Accounts defaulting to the Book', () => {
    const ids = accountsClearedByArchive('a' as BookId, [
      acct('1', 'a'),
      acct('2', 'b'),
      acct('3', null),
      acct('4', 'a'),
    ]);
    expect(ids).toEqual(['1', '4']);
  });
  it('delete guard refuses Home, then a used Book', () => {
    const r1 = checkBookDelete(home, {
      entries: 5,
      budgets: 0,
      loans: 0,
      taxFilings: 0,
      deletedItems: 0,
    });
    expect(!r1.ok && r1.error).toBe('home-book');
    const r2 = checkBookDelete(book('a'), {
      entries: 1,
      budgets: 0,
      loans: 0,
      taxFilings: 0,
      deletedItems: 0,
    });
    expect(!r2.ok && r2.error).toBe('in-use');
    expect(
      checkBookDelete(book('a'), {
        entries: 0,
        budgets: 0,
        loans: 0,
        taxFilings: 0,
        deletedItems: 0,
      }).ok,
    ).toBe(true);
  });
});

describe('businessChoices', () => {
  const all = { kind: 'all-except', bookId: HOME_BOOK_ID };
  it('is empty with no active Business Book', () => {
    expect(businessChoices([home])).toEqual([]);
    expect(businessChoices([home, book('a', { isArchived: true })])).toEqual([]);
  });
  it('gives one Book its name', () => {
    expect(businessChoices([home, book('a', { name: 'Shop' })])).toEqual([
      { label: 'Shop', scope: all },
    ]);
  });
  it('gives All business Books plus each Book in creation order', () => {
    const c = businessChoices([
      home,
      book('b', { name: 'B', sortOrder: 3 }),
      book('a', { name: 'A', sortOrder: 2 }),
      book('z', { name: 'Z', sortOrder: 4, isArchived: true }),
    ]);
    expect(c.map((x) => x.label)).toEqual(['All business Books', 'A', 'B']);
    expect(c[0]?.scope).toEqual(all);
    expect(c[1]?.scope).toEqual({ kind: 'one', bookId: 'a' });
  });
  it('uses the long layout for one active plus one archived', () => {
    const c = businessChoices([
      home,
      book('a', { name: 'A' }),
      book('z', { name: 'Z', sortOrder: 2, isArchived: true }),
    ]);
    expect(c.map((x) => x.label)).toEqual(['All business Books', 'A']);
  });
});

describe('isScopeOffered', () => {
  const books = [home, book('a'), book('z', { isArchived: true })];
  it('always offers all', () => {
    expect(isScopeOffered({ kind: 'all' }, [home])).toBe(true);
  });
  it('offers Home scopes only while a choice exists', () => {
    expect(isScopeOffered({ kind: 'one', bookId: HOME_BOOK_ID }, [home])).toBe(false);
    expect(isScopeOffered({ kind: 'all-except', bookId: HOME_BOOK_ID }, [home])).toBe(false);
    expect(isScopeOffered({ kind: 'one', bookId: HOME_BOOK_ID }, books)).toBe(true);
    expect(isScopeOffered({ kind: 'all-except', bookId: HOME_BOOK_ID }, books)).toBe(true);
  });
  it('offers a Business Book only while it is a choice', () => {
    expect(isScopeOffered({ kind: 'one', bookId: 'a' as BookId }, books)).toBe(true);
    expect(isScopeOffered({ kind: 'one', bookId: 'z' as BookId }, books)).toBe(false);
  });
  it('drops the scope of a deleted Book', () => {
    const afterDelete = [home, book('z')].filter((b) => b.id !== ('z' as BookId));
    expect(isScopeOffered({ kind: 'one', bookId: 'z' as BookId }, afterDelete)).toBe(false);
    expect(isScopeOffered({ kind: 'all-except', bookId: 'z' as BookId }, afterDelete)).toBe(false);
  });
});

describe('book picker', () => {
  const books = [
    book('b', { sortOrder: 2 }),
    book('z', { isArchived: true, sortOrder: 3 }),
    home,
    book('a'),
  ];
  it('lists active Books, Home first, plus an archived value', () => {
    expect(pickableBooks(books, null).map((b) => b.id)).toEqual(['home', 'a', 'b']);
    expect(pickableBooks(books, 'z' as BookId).map((b) => b.id)).toEqual(['home', 'a', 'b', 'z']);
  });
  it('is shown with an active Business Book or a non-Home value', () => {
    expect(isBookPickerShown(books, HOME_BOOK_ID)).toBe(true);
    expect(isBookPickerShown([home, book('z', { isArchived: true })], HOME_BOOK_ID)).toBe(false);
    expect(isBookPickerShown([home, book('z', { isArchived: true })], 'z' as BookId)).toBe(true);
  });
});
