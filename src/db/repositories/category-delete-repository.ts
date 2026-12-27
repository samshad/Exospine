import {
  binItemId,
  buildDeleteBundle,
  type Category,
  categoryDeleteTarget,
  type CategoryDeleteTarget,
  type CategoryId,
  type CategoryUsage,
  type SavedTitle,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { BUDGET_LIMIT_SELECT, type BudgetLimitRow, rowToBudgetLimit } from './budget-row';
import { guardedBundleStatements } from './guarded-delete-statements';
import { categoryExists } from './loan-guards';
import { joinFragments, placeholders, type SqlFragment } from './sql-fragment';
import { countUsage, unusedSql } from './usage-repository';

/**
 * What deleting `category` removes (02 §4.5): the domain target plus the Category Limits on the
 * Category and its Subcategories, read now so they ride in the bin item and come back with it.
 */
export async function getCategoryDeleteTarget(
  client: ReadClient,
  category: Category,
  categories: readonly Category[],
  savedTitles: readonly SavedTitle[],
): Promise<CategoryDeleteTarget> {
  const bare = categoryDeleteTarget(category, categories, savedTitles, []);
  const ids = [bare.category.id, ...bare.subcategories.map((sub) => sub.id)];
  const rows = await client.query<BudgetLimitRow>(
    `SELECT ${BUDGET_LIMIT_SELECT}
     FROM budget_category_limits WHERE category_id IN (${placeholders(ids.length)})
     ORDER BY budget_id, category_id`,
    ids,
  );
  return { ...bare, limits: rows.flatMap((row) => rowToBudgetLimit(row) ?? []) };
}

/**
 * Live Entries that name the Category as their main Category or as their Subcategory (a
 * Subcategory is named only by `subcategory_id`), and Recently Deleted items that name it.
 */
export async function getCategoryUsage(
  client: ReadClient,
  id: CategoryId,
): Promise<Required<CategoryUsage>> {
  return countUsage(client, { categoryId: id });
}

/**
 * The delete guard of `checkCategoryDelete`, in SQL: the Category is live, has no Subcategory
 * outside the target,
 * nothing uses it, and no Saved Title outside the target names it (it would be left pointing at
 * a deleted Category).
 */
function categoryGuard(target: CategoryDeleteTarget, ownItemId: string): SqlFragment {
  const id = target.category.id;
  const subIds = target.subcategories.map((sub) => sub.id);
  const titleIds = target.savedTitles.map((title) => title.id);
  const notIn = (ids: readonly string[]) =>
    ids.length === 0 ? '' : ` AND id NOT IN (${placeholders(ids.length)})`;
  return joinFragments(
    [
      categoryExists(id),
      {
        sql: `NOT EXISTS (SELECT 1 FROM categories WHERE parent_id = ?${notIn(subIds)})`,
        params: [id, ...subIds],
      },
      ...[id, ...subIds].map((usedId) => unusedSql({ categoryId: usedId }, ownItemId)),
      {
        sql: `NOT EXISTS (SELECT 1 FROM saved_titles
          WHERE (category_id = ? OR subcategory_id = ?)${notIn(titleIds)})`,
        params: [id, id, ...titleIds],
      },
    ],
    ' AND ',
  );
}

/**
 * One batch: the Category, its Subcategories and Saved Titles leave their tables, one Recently
 * Deleted item enters the bin and each removed row gets a Delete Marker stamped in SQL
 * `max(now, updated_at + 1)`. It writes nothing when the Category is gone or now in use.
 * Undo is `useUndoGroup`, which restores the bin item.
 */
export function deleteCategoryStatements(
  target: CategoryDeleteTarget,
  now: UtcMillis,
  groupId: string,
): Statement[] {
  const guard = categoryGuard(target, binItemId(groupId, target.category.id));
  return guardedBundleStatements(buildDeleteBundle([target], now, groupId), guard, now);
}
