import { type CategoryId, type EntryId } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useCategories } from '../hooks/use-categories';
import { useMergeCategory } from '../hooks/use-category-merge';
import { useSavedReports } from '../hooks/use-saved-reports';
import { seededFilters, seedReportsWith } from '../testing/saved-report-fixture';
import { createEntryStatement } from '../repositories/entries-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';

const cid = (id: string) => id as CategoryId;
const groceries = testCategory({ id: cid('groceries'), name: 'Groceries' });
const food = testCategory({ id: cid('food'), name: 'Food' });
const archivedFood = { ...food, isArchived: true };

describe('Category merge hook', () => {
  it('merges, refreshes the Categories list and leaves the bin empty', async () => {
    const database = await openBinDatabase();
    await writeBin(database, [
      ...categorySeed([groceries, food]),
      createEntryStatement(testEntry({ id: 'e1' as EntryId, categoryId: cid('groceries') })),
    ]);
    const { result } = renderHook(() => ({ merge: useMergeCategory(), list: useCategories() }), {
      wrapper: wrapperFor(database),
    });
    await waitFor(() => {
      expect(result.current.list.data?.map((c) => c.id)).toContain('groceries');
    });

    const res = await act(() =>
      result.current.merge.mutateAsync({ source: groceries, target: food }),
    );

    expect(res).toEqual({ kind: 'merged' });
    await waitFor(() => {
      expect(result.current.list.data?.map((c) => c.id)).not.toContain('groceries');
    });
    expect(await listAllBinItems(database.client)).toEqual([]);
  });

  it('remaps the Saved Report places and refreshes the Saved Reports list', async () => {
    const database = await openBinDatabase();
    await writeBin(database, categorySeed([groceries, food]));
    await seedReportsWith((s) => writeBin(database, s), {
      categoryIds: [cid('groceries'), cid('food')],
    });
    const { result } = renderHook(() => ({ merge: useMergeCategory(), saved: useSavedReports() }), {
      wrapper: wrapperFor(database),
    });
    await waitFor(() => {
      expect(result.current.saved.data?.[0]?.state.filter.categoryIds).toHaveLength(2);
    });

    await act(() => result.current.merge.mutateAsync({ source: groceries, target: food }));

    await waitFor(() => {
      expect(result.current.saved.data?.[0]?.state.filter.categoryIds).toEqual(['food']);
    });
    const held = await seededFilters(database.client);
    expect(held.bin.categoryIds).toEqual(['food']);
    expect(held.last.categoryIds).toEqual(['food']);
  });

  it('returns the refusal and writes nothing', async () => {
    const database = await openBinDatabase();
    await writeBin(database, categorySeed([groceries, archivedFood]));
    const write = vi.spyOn(database.tracker, 'write');
    const { result } = renderHook(() => useMergeCategory(), { wrapper: wrapperFor(database) });

    const res = await act(() => result.current.mutateAsync({ source: groceries, target: food }));

    expect(res).toEqual({ kind: 'refused', refusal: 'target-archived' });
    expect(write).not.toHaveBeenCalled();
  });
});
