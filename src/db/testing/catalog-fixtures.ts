import {
  type Book,
  type BookId,
  type Category,
  type CategoryId,
  type SavedTitle,
  type SavedTitleId,
  utcMillis,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { createBookStatement } from '../repositories/books-repository';
import { createCategoryStatement } from '../repositories/categories-repository';
import { createSavedTitleStatement } from '../repositories/saved-titles-repository';

/** A valid Contains rule for the Groceries Category; override any field. */
export function testSavedTitle(overrides: Partial<SavedTitle> = {}): SavedTitle {
  return {
    id: 'title-1' as SavedTitleId,
    pattern: 'Corner Store',
    matchMode: 'contains',
    categoryId: 'cat-groceries' as CategoryId,
    subcategoryId: null,
    sortOrder: 0,
    createdAt: utcMillis(1000),
    ...overrides,
  };
}

/**
 * One insert per Saved Title, for tests that need rows already stored. Like a real
 * create, each row goes to the end: `sortOrder` is ignored and set in list order.
 */
export function savedTitleSeed(titles: readonly SavedTitle[]): Statement[] {
  return titles.map((title) => createSavedTitleStatement(title, title.createdAt));
}

/** A valid main Expense Category; override any field. */
export function testCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: 'cat-1' as CategoryId,
    name: 'Food',
    kind: 'expense',
    parentId: null,
    colour: null,
    icon: null,
    emoji: null,
    sortOrder: 0,
    isArchived: false,
    ...overrides,
  };
}

/** A valid active Business Book; override any field. */
export function testBook(overrides: Partial<Book> = {}): Book {
  return {
    id: 'book-1' as BookId,
    name: 'Studio',
    kind: 'business',
    colour: null,
    icon: null,
    sortOrder: 1,
    isDefault: false,
    isArchived: false,
    ...overrides,
  };
}

/**
 * One insert per Category, for tests that need rows already stored. Like a real create,
 * each row goes to the end of its group: `sortOrder` is ignored. Archived rows are
 * flagged afterwards. Stored `updated_at` is 0.
 */
export function categorySeed(categories: readonly Category[]): Statement[] {
  return categories.flatMap((category) => [
    createCategoryStatement(category, utcMillis(0)),
    ...(category.isArchived
      ? [{ sql: 'UPDATE categories SET is_archived = 1 WHERE id = ?', params: [category.id] }]
      : []),
  ]);
}

/** One insert per Book, for tests that need rows already stored (Home already exists). */
export function bookSeed(books: readonly Book[]): Statement[] {
  return books.map((book) => createBookStatement(book, utcMillis(1000)));
}
