import {
  type Category,
  type CategoryId,
  type LevelMovePlan,
  levelMoveBinItem,
  type RecentlyDeletedItem,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import {
  endOfGroup,
  reorderCategoriesStatements,
  updateCategoryStatements,
} from './categories-repository';
import { pairRewriteStatements } from './category-rewrite-statements';
import { gatedUpsert, mergeStamp, tablesUnchanged } from './merge-guard';
import { listAllBinItems } from './recently-deleted-repository';
import { updateBinItemStatement } from './recently-deleted-statements';
import { customReportUnchanged, savedReportRemapStatements } from './saved-report-remap';
import { SET_STAMP, type SqlFragment, wherePart } from './sql-fragment';

/**
 * Moves the Category to its new level (last in the new group), then rewrites every Entry
 * and Saved Title that names it, Closed Accounts' Entries included, and the Category ids inside
 * `binItems` (the Recently Deleted payloads) so they restore onto the new pair (ADR 0016).
 * `savedReports` are the Saved Report remap statements, read by the caller, written last.
 */
export function levelMoveStatements(
  plan: LevelMovePlan,
  now: UtcMillis,
  binItems: readonly RecentlyDeletedItem[],
  savedReports: readonly Statement[] = [],
): Statement[] {
  const { category, rewrite } = plan;
  const order = endOfGroup(category.parentId, category.kind, category.id);
  return [
    {
      sql: `UPDATE categories SET parent_id = ?, kind = ?, sort_order = ${order.sql},
          ${SET_STAMP}
        WHERE id = ?`,
      params: [category.parentId, category.kind, ...order.params, now, category.id],
    },
    ...pairRewriteStatements(rewrite, now),
    ...binItems.flatMap((item) => {
      const next = levelMoveBinItem(item, plan);
      return next === null ? [] : [updateBinItemStatement(next, now)];
    }),
    ...savedReports,
  ];
}

/**
 * The guard "all that a level move is planned from is what it is now". Read it BEFORE the rows.
 * Entries, Saved Titles and Loans need none: the move finds them by a WHERE when it is written.
 */
export async function levelMoveUnchanged(client: ReadClient): Promise<SqlFragment> {
  return wherePart(
    await tablesUnchanged(client, ['categories', 'saved_reports', 'recently_deleted']),
    await customReportUnchanged(client),
  );
}

/** A level move with the rest of its save: the Category as it is to be, and the order of others. */
export interface LevelMoveSave {
  readonly plan: LevelMovePlan;
  readonly category: Category;
  readonly subcategoryOrder: readonly CategoryId[] | null;
}

/**
 * A level move, all or nothing. The Category's row is written first, only while `guard` holds. The
 * others run only while that row has the stamp this batch gave it AND stands under its new parent: a
 * rename in the same millisecond gives it that stamp too. The row's name, icon, colour and Kind go
 * LAST: that raises the stamp again, so the batch sent a second time changes nothing. No statement
 * in between may write that row.
 */
export async function levelMoveOnce(
  client: ReadClient,
  { plan, category, subcategoryOrder }: LevelMoveSave,
  guard: SqlFragment,
  now: UtcMillis,
): Promise<Statement[]> {
  const { id } = category;
  const remap = { categories: { remaps: [], pairRewrite: plan.rewrite } };
  const reports = await savedReportRemapStatements(client, remap, now);
  const [row, ...rest] = levelMoveStatements(plan, now, await listAllBinItems(client), reports);
  if (row === undefined) return [];
  const others = subcategoryOrder?.filter((other) => other !== id) ?? [];
  const [look, ...subcategories] = updateCategoryStatements(category, now);
  const begun: SqlFragment = {
    sql: 'EXISTS (SELECT 1 FROM categories WHERE id = ? AND ? = updated_at AND parent_id IS ?)',
    params: [id, await mergeStamp(client, 'categories', id, now), plan.category.parentId],
  };
  return [
    gatedUpsert(row, guard),
    ...[
      ...rest,
      ...reorderCategoriesStatements([], [others], now),
      ...subcategories,
      ...(look ? [look] : []),
    ].map((statement) => gatedUpsert(statement, begun)),
  ];
}
