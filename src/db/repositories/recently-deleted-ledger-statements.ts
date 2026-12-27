import {
  type BudgetLimit,
  type Category,
  type CategoryId,
  type RecentlyDeletedItem,
  type SavedTitle,
  type UtcMillis,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { BUDGET_LIMIT_INSERT_SELECT, limitInsertParams } from './budget-row';
import { deleteLimitRowStatement } from './recently-deleted-budget-statements';
import { BIN_EXISTS } from './recently-deleted-row';
import { deleteSavedTitleRowStatement, SAME_PATTERN } from './saved-titles-repository';
import { BOOK_COLUMNS, CATEGORY_COLUMNS, SAVED_TITLE_COLUMNS } from './table-columns';

type CategoryPayload = Extract<RecentlyDeletedItem['payload'], { type: 'category' }>;
type BookPayload = Extract<RecentlyDeletedItem['payload'], { type: 'book' }>;

/** Removes one Category row. The caller adds the marker (and, for a delete, the bin item). */
export function deleteCategoryRowStatement(id: CategoryId): Statement {
  return { sql: 'DELETE FROM categories WHERE id = ?', params: [id] };
}

/** Removes the Category, its Subcategories, its Saved Titles and its Category Limits, in that order. */
export function removeCategoryRowsStatements(payload: CategoryPayload): Statement[] {
  return [
    ...[payload.category, ...payload.subcategories].map((category) =>
      deleteCategoryRowStatement(category.id),
    ),
    ...payload.savedTitles.map((title) => deleteSavedTitleRowStatement(title.id)),
    ...payload.limits.map(deleteLimitRowStatement),
  ];
}

/** Removes the Book; the Home Book is never removed. */
export function removeBookRowsStatements(payload: BookPayload): Statement[] {
  return [{ sql: 'DELETE FROM books WHERE id = ? AND is_default = 0', params: [payload.book.id] }];
}

function guardedCategoryStatement(
  category: Category,
  itemId: string,
  updatedAt: UtcMillis,
): Statement {
  return {
    sql: `INSERT INTO categories (${CATEGORY_COLUMNS.join(', ')})
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE ${BIN_EXISTS} AND NOT EXISTS (SELECT 1 FROM categories WHERE id = ?)
        AND (? IS NULL OR EXISTS (SELECT 1 FROM categories WHERE id = ?))`,
    params: [
      category.id,
      category.name,
      category.kind,
      category.parentId,
      category.colour,
      category.icon,
      category.emoji,
      category.sortOrder,
      category.isArchived ? 1 : 0,
      updatedAt,
      updatedAt,
      itemId,
      category.id,
      category.parentId,
      category.parentId,
    ],
  };
}

/** A Saved Title whose pattern another live title now holds is skipped, silently (OD6). */
function guardedSavedTitleStatement(
  title: SavedTitle,
  itemId: string,
  updatedAt: UtcMillis,
): Statement {
  return {
    sql: `INSERT INTO saved_titles (${SAVED_TITLE_COLUMNS.join(', ')})
      SELECT ?, ?, ?, ?, ?, ?, ?, ?
      WHERE ${BIN_EXISTS}
        AND NOT EXISTS (SELECT 1 FROM saved_titles WHERE id = ?)
        AND NOT EXISTS (SELECT 1 FROM saved_titles WHERE ${SAME_PATTERN})`,
    params: [
      title.id,
      title.pattern,
      title.matchMode,
      title.categoryId,
      title.subcategoryId,
      title.sortOrder,
      title.createdAt,
      updatedAt,
      itemId,
      title.id,
      title.pattern,
    ],
  };
}

/**
 * A Category Limit back, only while the bin row exists, its Budget and Category are live and
 * the (Budget, Category) pair is free. A limit whose Budget is gone or in Recently Deleted stays
 * out: the Budget's own bin item carries its limits.
 */
function guardedLimitStatement(
  limit: BudgetLimit,
  itemId: string,
  updatedAt: UtcMillis,
): Statement {
  return {
    sql: `${BUDGET_LIMIT_INSERT_SELECT}
      WHERE ${BIN_EXISTS}
        AND EXISTS (SELECT 1 FROM budgets WHERE id = ?)
        AND EXISTS (SELECT 1 FROM categories WHERE id = ?)
        AND NOT EXISTS (
          SELECT 1 FROM budget_category_limits WHERE budget_id = ? AND category_id = ?)`,
    params: [
      ...limitInsertParams(limit, updatedAt),
      itemId,
      limit.budgetId,
      limit.categoryId,
      limit.budgetId,
      limit.categoryId,
    ],
  };
}

/**
 * Puts a Category back with its Subcategories, Saved Titles and Category Limits, each stamped `updatedAt` (newer
 * than the delete marker). Every insert is skipped when the bin row is gone or the live row exists,
 * and a Subcategory is skipped when its main Category is not live (it never comes back orphaned).
 */
export function reinsertCategoryRowsStatements(
  payload: CategoryPayload,
  itemId: string,
  updatedAt: UtcMillis,
): Statement[] {
  return [
    ...[payload.category, ...payload.subcategories].map((category) =>
      guardedCategoryStatement(category, itemId, updatedAt),
    ),
    ...payload.savedTitles.map((title) => guardedSavedTitleStatement(title, itemId, updatedAt)),
    ...payload.limits.map((limit) => guardedLimitStatement(limit, itemId, updatedAt)),
  ];
}

/** Puts a Book back, guarded like the Category rows. */
export function reinsertBookRowsStatements(
  payload: BookPayload,
  itemId: string,
  updatedAt: UtcMillis,
): Statement[] {
  const { book } = payload;
  return [
    {
      sql: `INSERT INTO books (${BOOK_COLUMNS.join(', ')})
        SELECT ?, ?, ?, ?, ?, ?, 0, ?, ?, ?
        WHERE ${BIN_EXISTS} AND NOT EXISTS (SELECT 1 FROM books WHERE id = ?)`,
      params: [
        book.id,
        book.name,
        book.kind,
        book.colour,
        book.icon,
        book.sortOrder,
        book.isArchived ? 1 : 0,
        updatedAt,
        updatedAt,
        itemId,
        book.id,
      ],
    },
  ];
}
