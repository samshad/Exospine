import {
  type AccountId,
  type BudgetId,
  type CategoryId,
  type EntryId,
  type MinorUnits,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, vi } from 'vitest';

import { useRemoveLimit, useUpsertLimit } from '../hooks/use-budget-limit-writes';
import { useDeleteBudget, useUpdateBudget } from '../hooks/use-budget-writes';
import { type LateMergeCategory, useMergeCategory } from '../hooks/use-category-merge';
import { useDeleteCategory } from '../hooks/use-category-writes';
import { useSaveCategory } from '../hooks/use-save-category';
import { useUpdateSavedReport } from '../hooks/use-saved-report-writes';
import { getBudget } from '../repositories/budgets-repository';
import { listCategories } from '../repositories/categories-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { createSavedReportStatements } from '../repositories/saved-reports-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { reportStateOf } from '../testing/saved-report-fixture';
import { setUp } from './installment-race-setup';

const cat = (id: string, over: Parameters<typeof testCategory>[0] = {}) =>
  testCategory({ id: id as CategoryId, name: id, ...over });
export const source = cat('m-source');
export const sub = cat('m-sub', { parentId: source.id });
export const target = cat('m-target');
export const other = cat('m-other');
export const from = testAccount({ id: 'acc-from' as AccountId, name: 'From', isDefault: false });
export const budget = testBudget({
  id: 'b-1' as BudgetId,
  amount: 50000 as MinorUnits,
  accountIds: [from.id],
  includedCategoryIds: [source.id],
});
export const edited = { ...budget, name: 'Food', amount: 75000 as MinorUnits };
export const reportId = 'r-1' as SavedReportId;
export const limitOn = (categoryId: CategoryId, amount: number) => ({
  budgetId: budget.id,
  categoryId,
  limitAmount: amount as MinorUnits,
  limitShare: null,
});

/** One database with a source Category (and a Subcategory) used by everything a merge rewrites. */
export async function open() {
  const app = await setUp();
  const { db, disk, database } = app;
  await db.transaction([
    ...categorySeed([source, sub, target, other]),
    accountStatement(from),
    budgetStatement(budget),
    ...createSavedReportStatements(
      {
        id: reportId,
        name: 'Food',
        state: reportStateOf({ search: 'old', categoryIds: [source.id] }),
        sortOrder: 0,
        createdAt: utcMillis(1),
        updatedAt: utcMillis(1),
      },
      utcMillis(1),
    ),
    createEntryStatement(testEntry({ id: 'e-1' as EntryId, categoryId: source.id })),
  ]);
  const onLate = vi.fn<(late: LateMergeCategory) => void>();
  const { result, unmount } = renderHook(
    () => ({
      mergeCategory: useMergeCategory(onLate),
      editBudget: useUpdateBudget(),
      removeBudget: useDeleteBudget(),
      setLimit: useUpsertLimit(),
      dropLimit: useRemoveLimit(),
      editReport: useUpdateSavedReport(),
      saveCategory: useSaveCategory(),
      removeCategory: useDeleteCategory(),
    }),
    { wrapper: wrapperFor(database) },
  );
  const hooks = () => result.current;
  /** Pressed while storage refuses writes: the Save Tracker keeps it. */
  const keep = async (press: () => Promise<unknown>) => {
    disk.failing = true;
    await act(async () => {
      await expect(press()).rejects.toThrow('Not saved yet');
    });
    disk.failing = false;
  };
  const storageBack = () =>
    act(async () => {
      await database.tracker.flush();
      await new Promise((go) => setTimeout(go, 20));
      expect(database.tracker.getState().unsavedCount).toBe(0);
    });
  const mergeCategory = () => hooks().mergeCategory.mutateAsync({ source, target });
  const stored = async () => {
    const row = await getBudget(db, budget.id);
    if (row === null) throw new Error('no Budget');
    return row;
  };
  const orphanLimits = () =>
    db.query(
      'SELECT category_id FROM budget_category_limits WHERE category_id NOT IN (SELECT id FROM categories)',
    );
  /** What the merge must hold to: no Entry on a Category that is gone, no third level. */
  const brokenRows = () =>
    db.query(
      `SELECT id FROM entries WHERE id = 'e-1' AND category_id NOT IN (SELECT id FROM categories)
       UNION ALL SELECT c.id FROM categories c WHERE c.parent_id IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM categories p WHERE p.id = c.parent_id AND p.parent_id IS NULL)
       UNION ALL SELECT e.id FROM entries e JOIN categories c ON c.id = e.category_id
         WHERE e.id = 'e-1' AND c.kind <> 'expense'`,
    );
  /** Every row a merge may touch: equal before and after means nothing was done. */
  const snapshot = async () => {
    const tables = [
      'categories',
      'entries',
      'budgets',
      'budget_category_limits',
      'saved_reports',
      'recently_deleted',
      'delete_markers',
    ];
    const rows: Record<string, unknown[]> = {};
    for (const table of tables) rows[table] = await db.query(`SELECT * FROM ${table}`);
    return rows;
  };
  const ids = async () => (await listCategories(db)).map((row) => row.id);
  const mergeMarkers = () =>
    db.query<{ id: string; deleted_at: number }>(
      `SELECT id, deleted_at FROM delete_markers WHERE id LIKE 'merge:%' ORDER BY id`,
    );
  return {
    ...app,
    unmount,
    hooks,
    onLate,
    keep,
    storageBack,
    mergeCategory,
    stored,
    orphanLimits,
    brokenRows,
    snapshot,
    ids,
    mergeMarkers,
  };
}
