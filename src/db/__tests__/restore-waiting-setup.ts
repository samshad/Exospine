// Real hooks over a real database whose storage can refuse one press, so that it waits.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, vi } from 'vitest';

import {
  buildDeleteBundle,
  type CategoryId,
  type DeleteTarget,
  planLevelMove,
  type RecentlyDeletedItem,
  utcMillis,
} from '@/domain';

import type { DbClient } from '../client/db-client';
import { useMergeAccounts } from '../hooks/use-account-merge';
import { useCreateBook, useDeleteBook } from '../hooks/use-book-writes';
import { useMergeCategory } from '../hooks/use-category-merge';
import { useCreateCategory, useDeleteCategory } from '../hooks/use-category-writes';
import { type LateCategorySave, useSaveCategory } from '../hooks/use-save-category';
import { useEmptyRecentlyDeleted, useRestoreItem } from '../hooks/use-restore-writes';
import { useCreateSavedReport } from '../hooks/use-saved-report-writes';
import { useSaveTaxFiling } from '../hooks/use-tax-filing-save';
import { useCreateTaxRate } from '../hooks/use-tax-rate-writes';
import { useUndoGroup } from '../hooks/use-undo-group';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import type { Database } from '../startup/start-database';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';

const lateCategory = vi.fn<(late: LateCategorySave) => void>();

const useHooks = () => ({
  book: useCreateBook(),
  category: useCreateCategory(),
  deleteBook: useDeleteBook(),
  mergeAccounts: useMergeAccounts(),
  deleteCategory: useDeleteCategory(),
  editCategory: useSaveCategory(lateCategory),
  empty: useEmptyRecentlyDeleted(),
  filing: useSaveTaxFiling(),
  merge: useMergeCategory(),
  rate: useCreateTaxRate(),
  report: useCreateSavedReport(),
  restore: useRestoreItem(),
  undo: useUndoGroup(),
});

export const main = (id: string) =>
  testCategory({ id: id as CategoryId, name: id, parentId: null });

export const sub = testCategory({ id: 'sub' as CategoryId, name: 'sub', parentId: main('a').id });

export const THIRD_LEVEL = `categories c JOIN categories p ON p.id = c.parent_id
  WHERE p.parent_id IS NOT NULL`;

/** Call at the top of a test file; the fields are filled before each test. */
export function waitingDatabase() {
  const env = {} as {
    storage: DbClient;
    database: Database;
    hooks: { readonly current: ReturnType<typeof useHooks> };
  };

  beforeEach(async () => {
    lateCategory.mockReset();
    env.storage = await createMemoryClient();
    env.database = await openBinDatabase(() => Promise.resolve(env.storage));
    env.hooks = renderHook(useHooks, { wrapper: wrapperFor(env.database) }).result;
  });

  const bin = async (target: DeleteTarget): Promise<RecentlyDeletedItem> => {
    const bundle = buildDeleteBundle([target], utcMillis(5000), 'g');
    await writeBin(env.database, deleteBundleStatements(bundle));
    const [item] = bundle.items;
    if (item === undefined) throw new Error('no item');
    return item;
  };

  /** Storage refuses this press for a moment, so the Save Tracker keeps it. */
  const waits = async (press: () => Promise<unknown>) => {
    const works = env.storage.transaction.bind(env.storage);
    env.storage.transaction = () => Promise.reject(new Error('disk full'));
    await act(() => expect(press()).rejects.toThrow('Not saved yet'));
    env.storage.transaction = works;
  };

  const count = async (from: string) =>
    (await env.database.client.query<{ n: number }>(`SELECT COUNT(*) AS n FROM ${from}`))[0]?.n;

  /** "a" becomes a Subcategory of "b". */
  const moveMainUnderB = () => {
    const plan = planLevelMove({ categoryId: main('a').id, parentId: main('b').id }, [
      main('a'),
      main('b'),
    ]);
    if (!plan.ok) throw new Error('no move');
    return env.hooks.current.editCategory.mutateAsync({
      category: plan.value.category,
      switchesKind: false,
      subcategoryOrder: null,
      move: plan.value,
    });
  };

  /** The move of "a" did not fit any more: told once, nothing waits, and "a" stands with "sub". */
  const moveNotSaved = async () => {
    await act(async () => {
      await env.database.tracker.flush();
      await env.database.tracker.settle(5000);
    });
    expect(lateCategory.mock.calls.map(([late]) => [late.kind, late.category.name])).toEqual([
      ['failed', 'a'],
    ]);
    expect(env.database.tracker.getState().unsavedCount).toBe(0);
    expect(await count("categories WHERE id = 'a' AND parent_id IS NULL")).toBe(1);
    expect(await count("categories WHERE id = 'sub' AND parent_id = 'a'")).toBe(1);
    expect(await count(THIRD_LEVEL)).toBe(0);
  };

  return Object.assign(env, {
    moveNotSaved,
    bin,
    waits,
    count,
    moveMainUnderB,
    inBin: () => count('recently_deleted'),
    restore: ({ id }: RecentlyDeletedItem) =>
      act(() => env.hooks.current.restore.mutateAsync({ itemId: id })),
    /** A Subcategory of "a" in Recently Deleted; "a" and "b" are live main Categories. */
    subInBin: async () => {
      await writeBin(env.database, categorySeed([main('a'), main('b')]));
      return bin({
        type: 'category',
        category: sub,
        subcategories: [],
        savedTitles: [],
        limits: [],
      });
    },
  });
}
