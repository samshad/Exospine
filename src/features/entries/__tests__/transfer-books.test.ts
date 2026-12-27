import { type AccountId, type Book, type BookId, type Entry } from '@/domain';
import { describe, expect, it } from 'vitest';

import { transferBooks } from '../model/transfer-books';
import { acc } from './transfer-form-fixtures';

const book = (id: string): Book =>
  ({ id: id as BookId, name: id, kind: 'business', isArchived: false }) as Book;
const work = book('work');
const shop = book('shop');
const half = (accountId: string, bookId: BookId): Entry =>
  ({ accountId: accountId as AccountId, bookId }) as Entry;

describe('transferBooks when a saved half moves Account', () => {
  const choice = (toId: string) => ({
    fromId: 'a' as AccountId,
    toId: toId as AccountId,
    fromBookId: null,
    toBookId: null,
  });
  const base = { books: [work, shop], viewedBook: undefined };

  it('keeps a Book set by hand earlier', () => {
    const books = transferBooks(choice('new'), {
      ...base,
      accounts: [
        acc('a'),
        acc('b', { defaultBookId: 'home' as BookId }),
        acc('new', { defaultBookId: shop.id }),
      ],
      halves: [half('a', work.id), half('b', work.id)],
    });
    expect(books.to).toBe(work.id);
  });

  it('follows the new Account when the Book was the old Account’s default', () => {
    const books = transferBooks(choice('new'), {
      ...base,
      accounts: [
        acc('a'),
        acc('b', { defaultBookId: work.id }),
        acc('new', { defaultBookId: shop.id }),
      ],
      halves: [half('a', work.id), half('b', work.id)],
    });
    expect(books.to).toBe(shop.id);
  });

  it('keeps a Book picked by hand on this edit', () => {
    const books = transferBooks(
      { ...choice('new'), toBookId: work.id },
      {
        ...base,
        accounts: [
          acc('a'),
          acc('b', { defaultBookId: work.id }),
          acc('new', { defaultBookId: shop.id }),
        ],
        halves: [half('a', work.id), half('b', work.id)],
      },
    );
    expect(books.to).toBe(work.id);
  });
});
