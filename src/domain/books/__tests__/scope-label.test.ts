import { describe, expect, it } from 'vitest';
import { HOME_BOOK_ID, type Book, type BookId } from '../book';
import {
  BUSINESS_BOOK_TEXT,
  HOME_BOOK_TEXT,
  businessChoices,
  scopeLabel,
  singleBusinessBook,
} from '../book-switcher';

function business(id: string, name: string, sortOrder: number): Book {
  return {
    id: id as BookId,
    name,
    kind: 'business',
    colour: null,
    icon: null,
    sortOrder,
    isDefault: false,
    isArchived: false,
  };
}

const shop = business('shop', 'Shop', 1);
const studio = business('studio', 'Studio', 2);

describe('singleBusinessBook', () => {
  it('is the one Business Book when it is the only one and active', () => {
    expect(singleBusinessBook([shop])).toBe(shop);
  });
  it('is null for none, several, or an archived one', () => {
    expect(singleBusinessBook([])).toBeNull();
    expect(singleBusinessBook([shop, studio])).toBeNull();
    expect(singleBusinessBook([{ ...shop, isArchived: true }])).toBeNull();
    expect(singleBusinessBook([shop, { ...studio, isArchived: true }])).toBeNull();
  });
  it('keeps businessChoices as it was', () => {
    expect(businessChoices([shop]).map((c) => c.label)).toEqual(['Shop']);
    expect(businessChoices([shop, studio]).map((c) => c.label)).toContain('Studio');
  });
});

describe('book texts', () => {
  it('are the words scopeLabel shows', () => {
    expect(HOME_BOOK_TEXT).toBe('Home');
    expect(BUSINESS_BOOK_TEXT).toBe('Business');
  });
});

describe('scopeLabel', () => {
  it('names all Books and Home', () => {
    expect(scopeLabel({ kind: 'all' }, [shop])).toBe('All Books');
    expect(scopeLabel({ kind: 'one', bookId: HOME_BOOK_ID }, [shop])).toBe('Home');
  });
  it('shows the Book name when there is one Business Book', () => {
    expect(scopeLabel({ kind: 'all-except', bookId: HOME_BOOK_ID }, [shop])).toBe('Shop');
  });
  it('shows the picked Book among several, else "Business"', () => {
    const books = [shop, studio];
    expect(scopeLabel({ kind: 'one', bookId: studio.id }, books)).toBe('Studio');
    expect(scopeLabel({ kind: 'all-except', bookId: HOME_BOOK_ID }, books)).toBe('Business');
  });
});
