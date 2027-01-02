import { type Category, type CategoryId, utcMillis, type UtcMillis } from '@/domain';
import {
  planSuggestedCategories,
  type SuggestedCategoriesPick,
} from '@/domain/categories/ready-made/suggestions';

import type { ReadClient, Statement } from '../client/db-client';
import { endOfGroup, listCategories } from './categories-repository';
import { CATEGORY_COLUMNS } from './table-columns';

export interface AddSuggestedCategoriesResult {
  readonly categoryIds: readonly CategoryId[];
  readonly subcategoryIds: readonly CategoryId[];
}

interface MarkerRow extends Record<string, string | number | null> {
  row_id: string;
  deleted_at: number;
}

function insertSuggestedStatement(
  category: Category,
  createdAt: UtcMillis,
  updatedAt: UtcMillis,
): Statement {
  const order = endOfGroup(category.parentId, category.kind, null);
  return {
    // A kept save is sent again later, so its parent and a same-name row are checked then.
    sql: `INSERT INTO categories (${CATEGORY_COLUMNS.join(', ')})
      SELECT ?, ?, ?, ?, ?, ?, ?, ${order.sql}, 0, ?, ?
      WHERE (? IS NULL OR EXISTS (SELECT 1 FROM categories WHERE id = ? AND parent_id IS NULL AND kind = ?))
        AND NOT EXISTS (SELECT 1 FROM categories WHERE parent_id IS ? AND name = ? COLLATE NOCASE)
      ON CONFLICT(id) DO NOTHING`,
    params: [
      category.id,
      category.name,
      category.kind,
      category.parentId,
      category.colour,
      category.icon,
      category.emoji,
      ...order.params,
      createdAt,
      updatedAt,
      category.parentId,
      category.parentId,
      category.kind,
      category.parentId,
      category.name,
    ],
  };
}

/**
 * Recomputes what is still missing against live Categories, then builds the statements to insert
 * Categories first and Subcategories second. Each row is stamped one above `now` and above its
 * newest Delete Marker so a Device no longer counts as untouched and a first join keeps the pick.
 */
export async function planAddSuggestedCategories(
  client: ReadClient,
  input: SuggestedCategoriesPick,
  now: UtcMillis,
): Promise<{
  readonly statements: Statement[];
  readonly result: AddSuggestedCategoriesResult;
}> {
  const [categories, markerRows] = await Promise.all([
    listCategories(client),
    client.query<MarkerRow>(
      `SELECT row_id, MAX(deleted_at) AS deleted_at
        FROM delete_markers
        WHERE table_name = 'categories'
        GROUP BY row_id`,
    ),
  ]);

  const newestMarker = new Map<string, number>(
    markerRows.map((row) => [row.row_id, row.deleted_at]),
  );
  const planned = planSuggestedCategories(categories, input);

  const stampFor = (id: string): UtcMillis => {
    const deletedAt = newestMarker.get(id);
    return utcMillis(Math.max(now + 1, (deletedAt ?? -1) + 1));
  };

  const statements: Statement[] = [
    ...planned.categories.map((category) =>
      insertSuggestedStatement(category, now, stampFor(category.id)),
    ),
    ...planned.subcategories.map((subcategory) =>
      insertSuggestedStatement(subcategory, now, stampFor(subcategory.id)),
    ),
  ];

  return {
    statements,
    result: {
      categoryIds: planned.categories.map((category) => category.id),
      subcategoryIds: planned.subcategories.map((subcategory) => subcategory.id),
    },
  };
}

/**
 * The plan's result narrowed to the ids stored now: the insert guard can hold a row back when a
 * same-name row or the parent was gone by the time of the write.
 */
export async function checkSuggestedCategoriesAdded(
  client: ReadClient,
  { categoryIds, subcategoryIds }: AddSuggestedCategoriesResult,
): Promise<AddSuggestedCategoriesResult> {
  const stored = new Set((await listCategories(client)).map((category) => category.id));
  return {
    categoryIds: categoryIds.filter((id) => stored.has(id)),
    subcategoryIds: subcategoryIds.filter((id) => stored.has(id)),
  };
}
