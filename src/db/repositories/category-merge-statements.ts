import {
  type Category,
  type CategoryId,
  type CategoryMergePlan,
  type CategoryMergeRefusal,
  checkCategoryMerge,
  deleteMarker,
  err,
  ok,
  planCategoryMerge,
  type RecentlyDeletedItem,
  type Result,
  type SubcategoryMove,
  type UtcMillis,
} from '@/domain';
import { categoryMergeBudget, mergeBinItem } from '@/domain/categories/category-merge-budget';

import type { ReadClient, Statement } from '../client/db-client';
import {
  listBudgetLimits,
  listBudgets,
  removeLimit,
  updateBudgetStatement,
  upsertLimit,
} from './budgets-repository';
import { listCategories, unarchiveCategoriesStatement } from './categories-repository';
import {
  pairRewriteStatements,
  remapCategoryColumnStatements,
} from './category-rewrite-statements';
import { guardedMarkerStatement } from './marker-statements';
import { mergeOnce, tablesUnchanged } from './merge-guard';
import { deleteCategoryRowStatement } from './recently-deleted-ledger-statements';
import { listAllBinItems } from './recently-deleted-repository';
import { updateBinItemStatement } from './recently-deleted-statements';
import { customReportUnchanged, savedReportRemapStatements } from './saved-report-remap';
import { joinFragments, SET_STAMP } from './sql-fragment';

function moveSubcategoryStatement(
  { subcategory, sortOrder }: SubcategoryMove,
  newParentId: CategoryId,
  now: UtcMillis,
): Statement {
  return {
    sql: `UPDATE categories SET parent_id = ?, sort_order = ?, ${SET_STAMP} WHERE id = ?`,
    params: [newParentId, sortOrder, now, subcategory.id],
  };
}

/**
 * The Delete Marker (stamped in SQL from the live row) and then the DELETE of one merged row. The
 * source's marker is the first statement of the merge (`mergeOnce`), so only its DELETE is here.
 */
function removeMergedCategoryStatements(
  sourceId: CategoryId,
  id: CategoryId,
  now: UtcMillis,
): Statement[] {
  if (id === sourceId) return [deleteCategoryRowStatement(id)];
  const marker = deleteMarker(
    `merge:${sourceId}`,
    { table: 'categories', id, updatedAt: now },
    now,
  );
  return [
    guardedMarkerStatement(marker, now, 'FROM categories WHERE id = ?', [id]),
    deleteCategoryRowStatement(id),
  ];
}

/**
 * Every live Budget after the merge: its Category lists follow the ids, the source's limits go
 * with a Delete Marker each (no bin item) and are added to the target's, and a moved
 * Subcategory's percent is recomputed. Budgets the merge does not touch write nothing.
 */
async function budgetStatements(
  client: ReadClient,
  plan: CategoryMergePlan,
  now: UtcMillis,
): Promise<Statement[]> {
  const statements: Statement[] = [];
  const stored = await listBudgets(client);
  const storedLimits = await listBudgetLimits(client);
  for (const budget of stored) {
    const { id } = budget;
    const limits = storedLimits.filter((limit) => limit.budgetId === id);
    const merged = categoryMergeBudget(budget, limits, plan);
    if (merged.budget !== budget) {
      statements.push(updateBudgetStatement(merged.budget, now));
    }
    statements.push(
      ...merged.dropped.flatMap((categoryId) =>
        removeLimit(id, categoryId, now, `merge:${plan.source.id}`),
      ),
      ...merged.changed.map((limit) => upsertLimit(limit, now)),
    );
  }
  return statements;
}

function planStatements(
  plan: CategoryMergePlan,
  binItems: readonly RecentlyDeletedItem[],
  budgets: readonly Statement[],
  savedReports: readonly Statement[],
  now: UtcMillis,
): Statement[] {
  const rewrites =
    plan.pairRewrite === null
      ? plan.remaps.flatMap((remap) => remapCategoryColumnStatements(remap, now))
      : pairRewriteStatements(plan.pairRewrite, now);
  const unarchive =
    plan.unarchiveIds.length > 0 ? [unarchiveCategoriesStatement(plan.unarchiveIds, now)] : [];
  const bin = binItems.flatMap((item) => {
    const next = mergeBinItem(item, plan);
    return next === null ? [] : [updateBinItemStatement(next, now)];
  });
  return [
    ...rewrites,
    ...plan.moves.map((move) => moveSubcategoryStatement(move, plan.target.id, now)),
    ...unarchive,
    ...budgets,
    ...savedReports,
    ...bin,
    ...plan.removedIds.flatMap((id) => removeMergedCategoryStatements(plan.source.id, id, now)),
  ];
}

/**
 * Atomic Category Merge batch (02 §4.5.6, ADR 0016): re-reads both Categories and re-checks the
 * merge on fresh rows (a refusal writes nothing), then moves Entries and Saved Titles, moves
 * and unarchives Subcategories, rewrites Recently Deleted payloads, and removes the merged rows,
 * each with a Delete Marker stamped in SQL. No Recently Deleted item and no Undo.
 */
export async function mergeCategoryStatements(
  client: ReadClient,
  source: Category,
  target: Category,
  now: UtcMillis,
): Promise<Result<Statement[], CategoryMergeRefusal>> {
  // Before the rows: a write between the two holds the merge back.
  const unchanged = await tablesUnchanged(client, [
    'categories',
    'budgets',
    'budget_category_limits',
    'saved_reports',
    'recently_deleted',
  ]);
  const sameView = await customReportUnchanged(client);
  const categories = await listCategories(client);
  const checked = checkCategoryMerge(source, target, categories);
  if (!checked.ok) return err(checked.error);
  const binItems = await listAllBinItems(client);
  const plan = planCategoryMerge(checked.value.source, checked.value.target, categories);
  const budgets = await budgetStatements(client, plan, now);
  const savedReports = await savedReportRemapStatements(client, { categories: plan }, now);
  const statements = planStatements(plan, binItems, budgets, savedReports, now);
  // `source.id` is last of the removed rows.
  const guard = joinFragments([unchanged, sameView], ' AND ');
  return ok(mergeOnce('categories', source.id, guard, statements, now));
}
