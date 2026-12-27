import { type BudgetId, type CategoryId, type EntryId, type MinorUnits } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect } from 'vitest';

import { useRemoveLimit, useUpsertLimit } from '../hooks/use-budget-limit-writes';
import { useDeleteBudget, useUndoDeleteBudget, useUpdateBudget } from '../hooks/use-budget-writes';
import { createEntryStatement } from '../repositories/entries-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { setUp } from './installment-race-setup';

export const budget = testBudget({ id: 'b-1' as BudgetId, name: 'Trip' });
const cat = (id: string) => testCategory({ id: id as CategoryId, name: id });
export const [first, second, third] = [cat('c-1'), cat('c-2'), cat('c-3')] as const;
export const limitOn = (categoryId: CategoryId, amount: number) => ({
  budgetId: budget.id,
  categoryId,
  limitAmount: amount as MinorUnits,
  limitShare: null,
});

export const LIMITS =
  'SELECT category_id AS c, limit_amount AS a FROM budget_category_limits ORDER BY category_id';

/** A Budget with `limits` (amount 100 each, on c-1, c-2 …) and one Entry put on it. */
export async function open(limits = 2) {
  const app = await setUp();
  const { db, disk, database } = app;
  await db.transaction([
    ...categorySeed([first, second, third]),
    budgetStatement(budget),
    createEntryStatement(testEntry({ id: 'e-1' as EntryId, manualBudgetId: budget.id })),
    ...[first, second].slice(0, limits).map((category) => ({
      sql: `INSERT INTO budget_category_limits
        (budget_id, category_id, limit_amount, limit_share, updated_at) VALUES (?, ?, 100, NULL, 1)`,
      params: [budget.id, category.id],
    })),
  ]);
  const { result } = renderHook(
    () => ({
      edit: useUpdateBudget(),
      remove: useDeleteBudget(),
      undo: useUndoDeleteBudget(),
      setLimit: useUpsertLimit(),
      dropLimit: useRemoveLimit(),
    }),
    { wrapper: wrapperFor(database) },
  );
  const hooks = () => result.current;
  const rename = (name: string) => hooks().edit.mutateAsync({ ...budget, name, opened: budget });
  const setLimit = (category: CategoryId, amount: number) =>
    hooks().setLimit.mutateAsync(limitOn(category, amount));
  const dropLimit = (categoryId: CategoryId) =>
    hooks().dropLimit.mutateAsync({ budgetId: budget.id, categoryId });
  const remove = () => hooks().remove.mutateAsync({ budgetId: budget.id });
  /** Deletes and returns the bin item id. */
  const deleted = async () => {
    const done = await act(remove);
    if (done.kind !== 'deleted') throw new Error('not deleted');
    return done.itemId;
  };
  const undo = (itemId: string) => act(() => hooks().undo.mutateAsync({ itemId }));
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
  const live = async () => ({
    names: (await db.query<{ name: string }>('SELECT name FROM budgets')).map((row) => row.name),
    limits: (await db.query<{ c: string; a: number }>(LIMITS)).map((row) => [row.c, row.a]),
  });
  /** What each bin item holds: the Budget's name and its limits. */
  const bin = async () =>
    (await listAllBinItems(db)).map(({ payload }) => {
      if (payload.type !== 'budget') throw new Error('not a Budget');
      return {
        name: payload.budget.name,
        limits: payload.limits.map((limit) => [limit.categoryId, limit.limitAmount]),
        manual: payload.manualEntryIds,
      };
    });
  /** `change` is written right before the next `times` writes, as by a second tab. */
  const otherTab = (sql: string, times = 1) => {
    const write = db.transaction.bind(db);
    let left = times;
    db.transaction = async (statements) => {
      if (left > 0) {
        left -= 1;
        await write([{ sql }]);
      }
      await write(statements);
    };
  };
  const markers = () =>
    db.query<{ n: number }>(
      "SELECT COUNT(*) AS n FROM delete_markers WHERE table_name = 'budgets'",
    );
  return {
    ...app,
    rename,
    setLimit,
    dropLimit,
    remove,
    deleted,
    undo,
    keep,
    storageBack,
    live,
    bin,
    otherTab,
    markers,
  };
}
export type DeleteApp = Awaited<ReturnType<typeof open>>;
