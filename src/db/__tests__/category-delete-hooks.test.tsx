import {
  buildDeleteBundle,
  type CategoryId,
  type EntryId,
  type SavedTitleId,
  utcMillis,
} from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useCategories } from '../hooks/use-categories';
import { useDeleteCategory } from '../hooks/use-category-writes';
import { useDeleteSavedTitle, useSavedTitles } from '../hooks/use-saved-titles';
import { useUndoGroup } from '../hooks/use-delete-writes';
import { getCategoryUsage } from '../repositories/category-delete-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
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
const food = testCategory({ id: cid('food'), name: 'Food' });
const snacks = testCategory({ id: cid('snacks'), name: 'Snacks', parentId: cid('food') });
const tid = 't1' as SavedTitleId;

describe('Category delete hooks', () => {
  it('refuses a Category with Subcategories and writes nothing', async () => {
    const database = await openBinDatabase();
    await writeBin(database, categorySeed([food, snacks]));
    const write = vi.spyOn(database.tracker, 'write');
    const { result } = renderHook(() => useDeleteCategory(), { wrapper: wrapperFor(database) });

    const res = await act(() => result.current.mutateAsync({ category: food }));

    expect(res).toMatchObject({
      kind: 'refused',
      refusal: 'has-subcategories',
      subcategoryCount: 1,
    });
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses a Category that only a Recently Deleted Entry names', async () => {
    const database = await openBinDatabase();
    const entry = testEntry({ id: 'e1' as EntryId, categoryId: cid('food') });
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry, categoryName: 'Food' }],
      utcMillis(5),
      'g0',
    );
    await writeBin(database, [...categorySeed([food]), ...deleteBundleStatements(bundle)]);
    const { result } = renderHook(() => useDeleteCategory(), { wrapper: wrapperFor(database) });

    const res = await act(() => result.current.mutateAsync({ category: food }));

    expect(res).toMatchObject({ kind: 'refused', refusal: 'in-use', usage: { deletedItems: 1 } });
    expect(await listAllBinItems(database.client)).toHaveLength(1);
  });

  it('refuses when a live Entry uses the Subcategory, even if the race happened after the screen read', async () => {
    const database = await openBinDatabase();
    await writeBin(database, [
      ...categorySeed([food, snacks]),
      createEntryStatement(
        testEntry({ id: 'e1' as EntryId, categoryId: cid('food'), subcategoryId: cid('snacks') }),
      ),
    ]);
    const { result } = renderHook(() => useDeleteCategory(), { wrapper: wrapperFor(database) });

    const res = await act(() => result.current.mutateAsync({ category: snacks }));

    expect(res).toMatchObject({ kind: 'refused', refusal: 'in-use', usage: { entries: 1 } });
    expect(await listAllBinItems(database.client)).toEqual([]);
  });

  it('deletes, refreshes the lists, keys the write per row and undoes by group id', async () => {
    const database = await openBinDatabase();
    await writeBin(database, [
      ...categorySeed([food, snacks]),
      ...savedTitleSeed([
        testSavedTitle({ id: tid, categoryId: cid('food'), subcategoryId: cid('snacks') }),
      ]),
    ]);
    const write = vi.spyOn(database.tracker, 'write');
    const wrapper = wrapperFor(database);
    const { result } = renderHook(
      () => ({
        categories: useCategories(),
        titles: useSavedTitles(),
        del: useDeleteCategory(),
        undo: useUndoGroup(),
      }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.titles.data).toHaveLength(1);
    });
    await waitFor(() => {
      expect(result.current.categories.data?.map((c) => c.id)).toContain('snacks');
    });
    const before = result.current.categories.data?.length ?? 0;

    const res = await act(() => result.current.del.mutateAsync({ category: snacks }));

    expect(res.kind).toBe('deleted');
    expect(write.mock.calls[0]?.[0]).toBe('category-delete:snacks');
    await waitFor(() => {
      expect(result.current.categories.data).toHaveLength(before - 1);
    });
    await waitFor(() => {
      expect(result.current.titles.data).toEqual([]);
    });
    // Its own copy in Recently Deleted is no use of it (ready-made Categories, plan §8).
    expect(await listAllBinItems(database.client)).toHaveLength(1);
    expect(await getCategoryUsage(database.client, cid('snacks'))).toMatchObject({
      deletedItems: 0,
    });

    if (res.kind !== 'deleted') throw new Error('not deleted');
    await act(() => result.current.undo.mutateAsync(res.groupId));
    await waitFor(() => {
      expect(result.current.categories.data).toHaveLength(before);
    });
    expect(await listSavedTitles(database.client)).toHaveLength(1);
  });

  it('deletes a Saved Title with a marker, no bin copy, and refreshes the list', async () => {
    const database = await openBinDatabase();
    await writeBin(database, savedTitleSeed([testSavedTitle({ id: tid })]));
    const write = vi.spyOn(database.tracker, 'write');
    const { result } = renderHook(
      () => ({ titles: useSavedTitles(), del: useDeleteSavedTitle() }),
      { wrapper: wrapperFor(database) },
    );
    await waitFor(() => {
      expect(result.current.titles.data).toHaveLength(1);
    });

    await act(() => result.current.del.mutateAsync(tid));

    expect(write.mock.calls[0]?.[0]).toBe('saved-title-delete:t1');
    await waitFor(() => {
      expect(result.current.titles.data).toEqual([]);
    });
    expect(await listAllBinItems(database.client)).toEqual([]);
  });
});
