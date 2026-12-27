import type { EntryId } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import {
  useDeleteForever,
  useEmptyRecentlyDeleted,
  useRestoreGroup,
  useRestoreItem,
} from '../hooks/use-restore-writes';
import { useApplyRetention, usePurgeExpired, useRetention } from '../hooks/use-retention';
import { getEntry } from '../repositories/entries-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { binEntry, binned, DAY, openBinDatabase as openDatabase } from '../testing/bin-fixture';

describe('restore and drop hooks', () => {
  it('restores one item and one group', async () => {
    const database = await openDatabase();
    const wrapper = wrapperFor(database);
    const one = await binned(database, binEntry('e1'), Date.now());
    await binned(database, binEntry('e2'), Date.now());
    const item = renderHook(() => useRestoreItem(), { wrapper });
    const group = renderHook(() => useRestoreGroup(), { wrapper });

    expect(await act(() => item.result.current.mutateAsync({ itemId: one }))).toEqual({
      kind: 'restored',
    });
    expect(await act(() => group.result.current.mutateAsync('g-e2'))).toEqual({
      restored: 1,
      kept: 0,
    });
    expect(await getEntry(database.client, 'e1' as EntryId)).not.toBeNull();
    expect(await getEntry(database.client, 'e2' as EntryId)).not.toBeNull();
  });

  it('Delete forever and Empty now report counts, and a gone item is a no-op', async () => {
    const database = await openDatabase();
    const wrapper = wrapperFor(database);
    const forever = renderHook(() => useDeleteForever(), { wrapper });
    const empty = renderHook(() => useEmptyRecentlyDeleted(), { wrapper });
    const one = await binned(database, binEntry('e1'), Date.now());
    await binned(database, binEntry('e2'), Date.now());

    expect(await act(() => forever.result.current.mutateAsync(one))).toBe(true);
    expect(await act(() => forever.result.current.mutateAsync(one))).toBe(false);
    expect(await act(() => empty.result.current.mutateAsync())).toBe(1);
    expect(await listAllBinItems(database.client)).toEqual([]);
  });
});

describe('retention hooks', () => {
  it('reads 30, applies a shorter value and purges nothing extra', async () => {
    const database = await openDatabase();
    const wrapper = wrapperFor(database);
    await binned(database, binEntry('old'), Date.now() - 20 * DAY);
    await binned(database, binEntry('new'), Date.now());
    const retention = renderHook(() => useRetention(), { wrapper });
    const apply = renderHook(() => useApplyRetention(), { wrapper });
    const purge = renderHook(() => usePurgeExpired(), { wrapper });
    await waitFor(() => {
      expect(retention.result.current.data).toBe(30);
    });

    expect(await act(() => purge.result.current.mutateAsync())).toBe(0);
    expect(await act(() => apply.result.current.mutateAsync(7))).toBe(1);
    expect(await act(() => purge.result.current.mutateAsync())).toBe(0);
    expect((await listAllBinItems(database.client)).map((i) => i.itemId)).toEqual(['new']);
  });
});
