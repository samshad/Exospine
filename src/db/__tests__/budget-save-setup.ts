import type { Budget, BudgetId, CategoryId } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { vi } from 'vitest';

import { type LateBudget, useCreateBudget, useUpdateBudget } from '../hooks/use-budget-writes';
import { useMergeCategory } from '../hooks/use-category-merge';
import { getBudget } from '../repositories/budgets-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { type AccountApp, open } from './account-merge-guard-setup';
import { budget, edited, other, source, target } from './category-merge-guard-setup';

type Mergers = Pick<AccountApp, 'mergeCategory' | 'mergeAccounts'>;
export const merges = [
  ['Category', (app: Mergers): Promise<unknown> => app.mergeCategory()],
  ['Account', (app: Mergers): Promise<unknown> => app.mergeAccounts()],
] as const;

export const FRESH = 'b-2' as BudgetId;

type Lists = Pick<Budget, 'accountIds' | 'includedCategoryIds' | 'excludedCategoryIds'>;
export const listsOf = (row: Budget): Lists => ({
  accountIds: row.accountIds,
  includedCategoryIds: row.includedCategoryIds,
  excludedCategoryIds: row.excludedCategoryIds,
});

/** The merge setup, its Budget stored with `over`, and the two saves of the Budget editor. */
export async function openSave(over: Partial<Budget> = {}) {
  const app = await open();
  const opened: Budget = { ...budget, ...over };
  const json = JSON.stringify;
  await app.db.transaction([
    {
      sql: `UPDATE budgets SET account_ids = ?, included_category_ids = ?,
        excluded_category_ids = ? WHERE id = ?`,
      params: [
        json(opened.accountIds),
        json(opened.includedCategoryIds),
        json(opened.excludedCategoryIds),
        budget.id,
      ],
    },
  ]);
  const onLate = vi.fn<(late: LateBudget) => void>();
  const { result, unmount } = renderHook(
    () => ({
      edit: useUpdateBudget(onLate),
      create: useCreateBudget(onLate),
      merge: useMergeCategory(),
    }),
    { wrapper: wrapperFor(app.database) },
  );
  return {
    ...app,
    onLate,
    leave: unmount,
    /** Saves name and amount, with `change`, as the editor that was opened with the stored Budget. */
    save: (change: Partial<Budget> = {}) =>
      result.current.edit.mutateAsync({
        ...opened,
        ...edited,
        ...listsOf(opened),
        ...change,
        opened,
      }),
    create: (change: Partial<Budget> = {}) =>
      result.current.create.mutateAsync({ ...budget, id: FRESH, ...change }),
    /** Merges one Category after the first merge: target into other. */
    mergeOn: () => result.current.merge.mutateAsync({ source: target, target: other }),
    mergeOther: () => result.current.merge.mutateAsync({ source: other, target }),
    now: async () => (await app.stored()).budget,
    fresh: async () => (await getBudget(app.db, FRESH))?.budget ?? null,
    row: () => app.db.query('SELECT * FROM budgets WHERE id = ?', [budget.id]),
    unsaved: () => app.database.tracker.getState().unsavedCount,
  };
}
export type SaveApp = Awaited<ReturnType<typeof openSave>>;

export const ALL = { accountIds: [], includedCategoryIds: [], excludedCategoryIds: [] };
export const drop = (table: 'accounts' | 'categories', id: string) => (app: SaveApp) =>
  app.db.transaction([{ sql: `DELETE FROM ${table} WHERE id = ?`, params: [id] }]);
/** What `onLate` heard, in order. */
export const told = (app: SaveApp) =>
  app.onLate.mock.calls.map(([late]) => ('kind' in late ? late.kind : late.saved));

/** The merge waits, the save is pressed and waits behind it, then storage is back. */
export async function mergeThenSave(
  app: SaveApp,
  merge: (app: Mergers) => Promise<unknown>,
  change: Partial<Budget> = {},
) {
  await app.keep(() => merge(app));
  await app.keep(() => app.save(change));
  await app.storageBack();
}

/** The merge waits; the save is pressed with storage back, and somebody waits for it. */
export async function saveBehindMerge(
  app: SaveApp,
  merge: (app: Mergers) => Promise<unknown>,
  change: Partial<Budget> = {},
) {
  await app.keep(() => merge(app));
  const result = await act(() => app.save(change));
  await app.storageBack();
  return result;
}

/** In the SQL of the check that follows a save, and in no other read. */
export const CHECK = 'EXISTS (SELECT 1 FROM delete_markers';

/** Runs `after` once, when the next save is written and before its check reads. */
export function afterTheSave(app: SaveApp, after: () => Promise<unknown>) {
  const { client } = app.database;
  const read = client.query.bind(client);
  client.query = async (sql, params) => {
    if (sql.includes(CHECK)) {
      client.query = read;
      await new Promise((go) => setTimeout(go, 5));
      await after();
    }
    return read(sql, params);
  };
}

export const cats = (...rows: readonly { readonly id: CategoryId }[]) => rows.map(({ id }) => id);
export { source, target, other };
