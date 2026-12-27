import { type CategoryId, type EntryId, binItemId, planLevelMove } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useDeleteCategory } from '../hooks/use-category-writes';
import { useSaveCategory } from '../hooks/use-save-category';
import { useDeleteEntry } from '../hooks/use-delete-writes';
import { useRecentlyDeleted } from '../hooks/use-recently-deleted';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { useSavedReports } from '../hooks/use-saved-reports';
import { seededFilters, seedReportsWith } from '../testing/saved-report-fixture';
import { listCategories } from '../repositories/categories-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { listSavedTitles } from '../repositories/saved-titles-repository';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import {
  categorySeed,
  savedTitleSeed,
  testCategory,
  testSavedTitle,
} from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';

const cid = (id: string) => id as CategoryId;
const cat = (id: string, over: Parameters<typeof testCategory>[0] = {}) =>
  testCategory({ id: cid(id), name: id, ...over });

async function setup(categories: ReturnType<typeof cat>[], more = [] as never[]) {
  const database = await openBinDatabase();
  await writeBin(database, [...categorySeed(categories), ...more]);
  const hooks = renderHook(
    () => ({
      bin: useRecentlyDeleted(),
      save: useSaveCategory(),
      delCategory: useDeleteCategory(),
      delEntry: useDeleteEntry(),
      restore: useRestoreItem(),
      saved: useSavedReports(),
    }),
    { wrapper: wrapperFor(database) },
  );
  await waitFor(() => {
    expect(hooks.result.current.bin.data).toEqual([]);
  });
  const move = async (categoryId: string, parentId: string | null) => {
    const plan = planLevelMove(
      { categoryId: cid(categoryId), parentId: parentId === null ? null : cid(parentId) },
      await listCategories(database.client),
    );
    if (!plan.ok) throw new Error(plan.error);
    await act(() =>
      hooks.result.current.save.mutateAsync({
        category: plan.value.category,
        switchesKind: false,
        subcategoryOrder: null,
        move: plan.value,
      }),
    );
  };
  return { database, hooks, move };
}

describe('Level move with Recently Deleted, through the hooks', () => {
  it('a deleted Entry restores onto the new pair after its Subcategory becomes a main Category', async () => {
    const { database, hooks, move } = await setup([
      cat('food'),
      cat('coffee', { parentId: cid('food') }),
    ]);
    await writeBin(database, [
      createEntryStatement(
        testEntry({ id: 'e1' as EntryId, categoryId: cid('food'), subcategoryId: cid('coffee') }),
      ),
    ]);
    const entry = await getEntry(database.client, 'e1' as EntryId);
    if (!entry) throw new Error('fixture');
    const groupId = await act(() =>
      hooks.result.current.delEntry.mutateAsync({ entry, categoryName: 'Food' }),
    );
    await waitFor(() => {
      expect(hooks.result.current.bin.data).toHaveLength(1);
    });

    await move('coffee', null);

    // The save refreshed the bin list (BIN_REFRESH) with the rewritten payload.
    await waitFor(() => {
      expect(hooks.result.current.bin.data?.[0]?.payload).toMatchObject({
        entry: { categoryId: 'coffee', subcategoryId: null },
      });
    });
    const outcome = await act(() =>
      hooks.result.current.restore.mutateAsync({ itemId: binItemId(groupId, 'e1') }),
    );
    expect(outcome).toEqual({ kind: 'restored' });
    expect(await getEntry(database.client, 'e1' as EntryId)).toMatchObject({
      categoryId: 'coffee',
      subcategoryId: null,
    });
  });
});

describe('Level move with Saved Reports, through the hooks', () => {
  it('rewrites the Saved Report places and refreshes the Saved Reports list', async () => {
    const { database, hooks, move } = await setup([
      cat('food'),
      cat('coffee', { parentId: cid('food') }),
    ]);
    await seedReportsWith((s) => writeBin(database, s), { categoryIds: [cid('food')] });

    await move('coffee', null);

    await waitFor(() => {
      expect(hooks.result.current.saved.data?.[0]?.state.filter.categoryIds).toEqual([
        'food',
        'coffee',
      ]);
    });
    const held = await seededFilters(database.client);
    expect(held.bin.categoryIds).toEqual(['food', 'coffee']);
    expect(held.last.categoryIds).toEqual(['food', 'coffee']);
  });
});

describe('Restore after the parent became a Subcategory (02 §4.5.7 item 7)', () => {
  const tree = () => [cat('food'), cat('groceries'), cat('milk', { parentId: cid('groceries') })];
  const deleteMilk = async (ctx: Awaited<ReturnType<typeof setup>>) => {
    const milk = (await listCategories(ctx.database.client)).find((c) => c.id === 'milk');
    if (!milk) throw new Error('fixture');
    const res = await act(() =>
      ctx.hooks.result.current.delCategory.mutateAsync({ category: milk }),
    );
    if (res.kind !== 'deleted') throw new Error('not deleted');
    return binItemId(res.groupId, 'milk');
  };

  it('puts Milk under the top main, with its Saved Titles, never three levels deep', async () => {
    const ctx = await setup(
      tree(),
      savedTitleSeed([
        testSavedTitle({ categoryId: cid('groceries'), subcategoryId: cid('milk') }),
      ]) as never[],
    );
    const itemId = await deleteMilk(ctx);
    await ctx.move('groceries', 'food');

    const outcome = await act(() => ctx.hooks.result.current.restore.mutateAsync({ itemId }));

    expect(outcome).toEqual({ kind: 'restored' });
    const all = await listCategories(ctx.database.client);
    expect(all.find((c) => c.id === 'milk')).toMatchObject({ parentId: 'food' });
    expect(all.find((c) => c.id === 'groceries')).toMatchObject({ parentId: 'food' });
    expect(await listSavedTitles(ctx.database.client)).toMatchObject([
      { categoryId: 'food', subcategoryId: 'milk' },
    ]);
  });

  it('keeps the existing results: a same-name Subcategory refuses, an archived top main restores', async () => {
    const clash = await setup(tree());
    const clashId = await deleteMilk(clash);
    await clash.move('groceries', 'food');
    await writeBin(
      clash.database,
      categorySeed([cat('milk2', { name: 'Milk', parentId: cid('food') })]),
    );
    expect(
      await act(() => clash.hooks.result.current.restore.mutateAsync({ itemId: clashId })),
    ).toEqual({ kind: 'refused', check: { kind: 'name-taken', name: 'milk' } });

    const archived = await setup(tree());
    const archivedId = await deleteMilk(archived);
    await archived.move('groceries', 'food');
    await writeBin(archived.database, categorySeed([cat('food', { isArchived: true })]));
    expect(
      await act(() => archived.hooks.result.current.restore.mutateAsync({ itemId: archivedId })),
    ).toEqual({ kind: 'restored' });
    expect(
      (await listCategories(archived.database.client)).find((c) => c.id === 'milk'),
    ).toMatchObject({
      parentId: 'food',
    });
  });
});
