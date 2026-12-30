import {
  type AmountBasis,
  type CategoryId,
  EMPTY_FILTER,
  type EntryFilter,
  type EntryId,
  type MinorUnits,
  type TaxRate,
} from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { queryKeys } from '../hooks/query-keys';
import { useFilteredTotals, useSelectAllKeys } from '../hooks/use-filtered-entries';
import { useSelectionRows } from '../hooks/use-selection-rows';
import { type Database, startDatabase } from '../startup/start-database';
import { entrySeed } from '../testing/seeds';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

let writer: DbClient | null = null;

async function openDatabase(): Promise<Database> {
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: async () => {
      writer = await createMemoryClient();
      return writer;
    },
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  return result.database;
}

async function setup() {
  const database = await openDatabase();
  const ids = ['a1', 'a2'].map((s) => s as EntryId);
  await writer?.transaction(
    entrySeed(ids.map((id) => testEntry({ id, title: id === 'a1' ? 'Milk' : 'Bread' }))),
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = wrapperFor(database, queryClient);
  return { queryClient, wrapper };
}

const ALL = { kind: 'all' } as const;
const searching: EntryFilter = { ...EMPTY_FILTER, search: 'milk' };

describe('useFilteredTotals', () => {
  it('stays off while no search or filter is active', async () => {
    const { wrapper } = await setup();
    const { result } = renderHook(() => useFilteredTotals(EMPTY_FILTER, ALL), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(result.current.data).toBeUndefined();
  });

  it('reads the totals of a search', async () => {
    const { wrapper, queryClient } = await setup();
    await writer?.transaction(categorySeed([testCategory({ id: 'cat-groceries' as CategoryId })]));
    const { result } = renderHook(() => useFilteredTotals(searching, ALL), { wrapper });
    await waitFor(() => {
      expect(result.current.data).toHaveLength(1);
    });
    expect(queryClient.getQueryState(queryKeys.entriesTotals(searching, ALL))).toBeDefined();
  });

  it('gives both bases from one key with one read', async () => {
    const { wrapper, queryClient } = await setup();
    await writer?.transaction([
      ...categorySeed([testCategory()]),
      ...entrySeed([
        testEntry({
          id: 'a3' as EntryId,
          title: 'Paint',
          categoryId: testCategory().id,
          taxRate: 13000 as TaxRate,
          taxAmount: 130 as MinorUnits,
        }),
      ]),
    ]);
    const paint: EntryFilter = { ...EMPTY_FILTER, search: 'paint' };
    const { result, rerender } = renderHook(
      (basis: AmountBasis | undefined) => useFilteredTotals(paint, ALL, true, basis),
      { wrapper, initialProps: undefined as AmountBasis | undefined },
    );
    await waitFor(() => {
      expect(result.current.data?.[0]?.expense).toBe(1200);
    });
    rerender('pre-tax');
    // At once, from what was read: the totals never go blank.
    expect(result.current.data?.[0]?.expense).toBe(1070);
    expect(result.current.fetchStatus).toBe('idle');
    rerender('full');
    expect(result.current.data?.[0]?.expense).toBe(1200);
    const queries = queryClient.getQueryCache().findAll({ queryKey: queryKeys.entries });
    expect(queries).toHaveLength(1);
    expect(queries[0]?.state.dataUpdateCount).toBe(1);
  });
});

describe('useSelectAllKeys', () => {
  it('reads every match on demand', async () => {
    const { wrapper } = await setup();
    const { result } = renderHook(() => useSelectAllKeys(), { wrapper });
    let keys: string[] = [];
    await act(async () => {
      keys = await result.current(EMPTY_FILTER, ALL);
    });
    expect(keys.sort()).toEqual(['a1', 'a2']);
  });
});

describe('useSelectionRows', () => {
  it('is off for no keys, and reads under the entries key otherwise', async () => {
    const { wrapper, queryClient } = await setup();
    const none = renderHook(() => useSelectionRows([]), { wrapper });
    expect(none.result.current.fetchStatus).toBe('idle');
    const some = renderHook(() => useSelectionRows(['a1']), { wrapper });
    await waitFor(() => {
      expect(some.result.current.data).toHaveLength(1);
    });
    expect(queryClient.getQueryState(queryKeys.entriesSelection(['a1']))).toBeDefined();
    expect(queryKeys.entriesSelection(['a1'])[0]).toBe(queryKeys.entries[0]);
  });
});
