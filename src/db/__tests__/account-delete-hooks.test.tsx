import { useMergeAccounts } from '../hooks/use-account-merge';
import {
  type Account,
  type AccountId,
  buildDeleteBundle,
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  utcMillis,
} from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { wrapperFor } from '@/db/testing';

import {
  useAccountUsage,
  useCreateAccount,
  useDeleteAccount,
  usePurgeAccountDeletedEntries,
  useUndoDeleteAccount,
} from '../index';
import { createAccountStatements, listAccounts } from '../repositories/accounts-repository';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { deleteBudgetStatements } from '../repositories/budget-delete-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { openBinDatabase as openDatabase, writeBin as write } from '../testing/bin-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { testEntry } from '../testing/entry-fixture';

const aid = (t: string) => t as AccountId;
const newAccount = (id: string): Account => ({
  id: aid(id),
  name: id,
  type: 'checking',
  last4: null,
  currency: 'CAD' as CurrencyCode,
  defaultBookId: null,
  colour: null,
  sortOrder: 0,
  isDefault: false,
  isClosed: false,
});

describe('account delete, undo, purge, and usage hooks', () => {
  it('deletes an Account, hands off Primary, and undoes both', async () => {
    const database = await openDatabase();
    const a1 = newAccount('a1');
    await write(database, [
      ...createAccountStatements(a1, null, utcMillis(1)),
      setDevicePreferenceStatement('primaryAccountId', aid('a1')),
    ]);

    const wrapper = wrapperFor(database);
    const del = renderHook(() => useDeleteAccount(), { wrapper });
    const undo = renderHook(() => useUndoDeleteAccount(), { wrapper });

    const res = await act(() =>
      del.result.current.mutateAsync({ account: a1, primaryId: aid('a1') }),
    );
    if (res.kind !== 'deleted') throw new Error('not deleted');
    expect((await listAccounts(database.client)).some((a) => a.id === 'a1')).toBe(false);
    expect(await getDevicePreference(database.client, 'primaryAccountId')).toBe(DEFAULT_ACCOUNT_ID);

    await act(() => undo.result.current.mutateAsync(res));
    expect((await listAccounts(database.client)).some((a) => a.id === 'a1')).toBe(true);
    expect(await getDevicePreference(database.client, 'primaryAccountId')).toBe('a1');
  });

  it('refreshes the Loans after an Account write and an Account delete (Installments move with it)', async () => {
    const database = await openDatabase();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const spy = vi.spyOn(queryClient, 'invalidateQueries');
    const wrapper = wrapperFor(database, queryClient);
    const create = renderHook(() => useCreateAccount(), { wrapper });
    const del = renderHook(() => useDeleteAccount(), { wrapper });
    const a1 = newAccount('a1');
    const refreshed = () => spy.mock.calls.map(([filters]) => filters?.queryKey);

    await act(() => create.result.current.mutateAsync({ account: a1, starting: null }));
    expect(refreshed()).toContainEqual(['loans']);
    spy.mockClear();
    await act(() => del.result.current.mutateAsync({ account: a1, primaryId: null }));
    expect(refreshed()).toContainEqual(['loans']);
  });

  it('refreshes the Saved Reports and the remembered Custom Report after an Account merge (B6)', async () => {
    const database = await openDatabase();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const spy = vi.spyOn(queryClient, 'invalidateQueries');
    const source = newAccount('src');
    const target = newAccount('tgt');
    await write(database, [
      ...createAccountStatements(source, null, utcMillis(1)),
      ...createAccountStatements(target, null, utcMillis(1)),
    ]);
    const merge = renderHook(() => useMergeAccounts(), {
      wrapper: wrapperFor(database, queryClient),
    });

    await act(() => merge.result.current.mutateAsync({ source, target }));
    const refreshed = spy.mock.calls.map(([filters]) => filters?.queryKey);
    expect(refreshed).toContainEqual(['saved-reports']);
    expect(refreshed).toContainEqual(['device-preference', 'customReportLast']);
  });

  it('useAccountUsage combines live Entries and Recently Deleted refs, and usePurgeAccountDeletedEntries clears bin refs', async () => {
    const database = await openDatabase();
    const a1 = newAccount('a1');
    const live = testEntry({ id: 'e-live' as EntryId, accountId: aid('a1') });
    const binned = testEntry({ id: 'e-bin' as EntryId, accountId: aid('a1') });
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry: binned, categoryName: null }],
      utcMillis(5),
      'g-bin',
    );
    await write(database, [
      ...createAccountStatements(a1, null, utcMillis(1)),
      createEntryStatement(live),
      ...deleteBundleStatements({ groupId: 'g-bin', items: bundle.items, markers: [] }),
    ]);

    const wrapper = wrapperFor(database);
    const usage = renderHook(() => useAccountUsage(aid('a1')), { wrapper });
    const purge = renderHook(() => usePurgeAccountDeletedEntries(), { wrapper });

    await waitFor(() => {
      expect(usage.result.current.data).toEqual({
        entries: 1,
        budgets: 0,
        loans: 0,
        deletedEntries: 1,
        deletedItems: 0,
      });
    });

    const purged = await act(() => purge.result.current.mutateAsync(aid('a1')));
    expect(purged).toBe(1);
    expect(await listAllBinItems(database.client)).toEqual([]);

    await waitFor(() => {
      expect(usage.result.current.data).toEqual({
        entries: 1,
        budgets: 0,
        loans: 0,
        deletedEntries: 0,
        deletedItems: 0,
      });
    });
  });

  it('usePurgeAccountDeletedEntries leaves a deleted Budget naming the Account, and does not count it', async () => {
    const database = await openDatabase();
    const a1 = newAccount('a1');
    const budget = testBudget({ accountIds: [aid('a1')] });
    const binned = testEntry({ id: 'e-bin' as EntryId, accountId: aid('a1') });
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry: binned, categoryName: null }],
      utcMillis(5),
      'g-bin',
    );
    await write(database, [
      ...createAccountStatements(a1, null, utcMillis(1)),
      budgetStatement(budget),
    ]);
    await write(database, [
      ...deleteBudgetStatements(
        budget,
        [],
        { manualEntryIds: [], excludedEntryIds: [] },
        utcMillis(9000),
        'g-budget',
      ),
      ...deleteBundleStatements({ groupId: 'g-bin', items: bundle.items, markers: [] }),
    ]);

    const purge = renderHook(() => usePurgeAccountDeletedEntries(), {
      wrapper: wrapperFor(database),
    });
    const purged = await act(() => purge.result.current.mutateAsync(aid('a1')));

    expect(purged).toBe(1);
    const left = await listAllBinItems(database.client);
    expect(left.map((i) => i.itemType)).toEqual(['budget']);
  });
});
