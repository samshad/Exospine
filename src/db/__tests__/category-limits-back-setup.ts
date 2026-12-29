// A Category with a limit in Recently Deleted while its Budget changes, over the real hooks.
import { act, renderHook } from '@testing-library/react';

import type { BudgetId, CategoryId, LimitMode } from '@/domain';

import type { Statement } from '../client/db-client';
import { useConvertAllLimits } from '../hooks/use-budget-limit-writes';
import { useDeleteBudget } from '../hooks/use-budget-writes';
import type { UndoGroupResult } from '../hooks/use-undo-group';
import type { RestoreOutcome } from '../repositories/recently-deleted-restore';
import { writeBin } from '../testing/bin-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';
import { waitingDatabase } from './restore-waiting-setup';

export const PETS = 'pets' as CategoryId;
export const FOOD = 'food' as CategoryId;
export const COFFEE = 'coffee' as CategoryId;
export const B1 = 'b-1' as BudgetId;
export const B2 = 'b-2' as BudgetId;

export const category = {
  pets: testCategory({ id: PETS, name: 'Zed Pets', sortOrder: 20 }),
  food: testCategory({ id: FOOD, name: 'Zed Food', sortOrder: 21 }),
  coffee: testCategory({ id: COFFEE, name: 'Zed Coffee', parentId: FOOD }),
};

export type Way = 'undo' | 'restore';
export const WAYS: readonly Way[] = ['undo', 'restore'];

export interface LimitSeed {
  budget?: BudgetId;
  category: CategoryId;
  amount?: number;
  share?: number;
}

export const limitRow = (budget: BudgetId, id: CategoryId, amount?: number, share?: number) => ({
  budget_id: budget,
  category_id: id,
  limit_amount: amount ?? null,
  limit_share: share ?? null,
});

export function limitRestoreDatabase() {
  const env = waitingDatabase();

  /** Budgets of 400.00 that count all Categories, the three Categories and these limits. */
  const seed = (limits: readonly LimitSeed[], modes: Partial<Record<BudgetId, LimitMode>> = {}) => {
    const budgets = [B1, ...(limits.some((l) => l.budget === B2) ? [B2] : [])];
    return writeBin(env.database, [
      ...categorySeed(Object.values(category)),
      ...budgets.map((id) =>
        budgetStatement(
          testBudget({
            id,
            name: `Zed ${id}`,
            amount: 40000 as ReturnType<typeof testBudget>['amount'],
            limitMode: modes[id] ?? 'fixed',
          }),
        ),
      ),
      ...limits.map((l) => ({
        sql: `INSERT INTO budget_category_limits
          (budget_id, category_id, limit_amount, limit_share, updated_at) VALUES (?, ?, ?, ?, 0)`,
        params: [l.budget ?? B1, l.category, l.amount ?? null, l.share ?? null],
      })),
    ]);
  };

  /** The app's delete; returns its group id. */
  const remove = async (id: CategoryId) => {
    const found = Object.values(category).find((c) => c.id === id);
    if (found === undefined) throw new Error('unknown Category');
    const result = await act(() =>
      env.hooks.current.deleteCategory.mutateAsync({ category: found }),
    );
    if (result.kind !== 'deleted') throw new Error(`not deleted: ${result.kind}`);
    return result.groupId;
  };

  const press = (
    way: Way,
    groupId: string,
    id: CategoryId,
  ): Promise<UndoGroupResult | RestoreOutcome> =>
    way === 'undo'
      ? env.hooks.current.undo.mutateAsync(groupId)
      : env.hooks.current.restore.mutateAsync({ itemId: `${groupId}:${id}` });

  return Object.assign(env, {
    seed,
    remove,
    press,
    comeBack: (way: Way, groupId: string, id: CategoryId) => act(() => press(way, groupId, id)),
    switchTo: (toMode: LimitMode) => {
      const hook = renderHook(() => useConvertAllLimits(), {
        wrapper: wrapperFor(env.database),
      }).result;
      return act(() => hook.current.mutateAsync({ budgetId: B1, toMode }));
    },
    /** The app's Budget delete; returns the bin item id. */
    deleteBudget: async () => {
      const hook = renderHook(() => useDeleteBudget(), {
        wrapper: wrapperFor(env.database),
      }).result;
      const result = await act(() => hook.current.mutateAsync({ budgetId: B1 }));
      if (result.kind !== 'deleted') throw new Error('Budget not deleted');
      return result.itemId;
    },
    /** Another write lands just before each of the next `times` writes of the app. */
    between: (statements: readonly Statement[], times = 1) => {
      const works = env.storage.transaction.bind(env.storage);
      let left = times;
      env.storage.transaction = async (writes, options) => {
        if (left > 0) {
          left -= 1;
          await works(statements);
        }
        return works(writes, options);
      };
    },
    limits: () =>
      env.database.client.query(
        `SELECT budget_id, category_id, limit_amount, limit_share FROM budget_category_limits
          ORDER BY budget_id, category_id`,
      ),
  });
}
