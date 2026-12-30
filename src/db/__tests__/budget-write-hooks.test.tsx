import type { BudgetId } from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { saveKeys } from '../save/save-keys';
import { useBudget, useBudgets } from '../hooks/use-budgets';
import {
  useArchiveBudget,
  useCreateBudget,
  useReorderBudgets,
  useUnarchiveBudget,
  useUpdateBudget,
} from '../hooks/use-budget-writes';
import { startDatabase } from '../startup/start-database';
import { testBudget } from '../testing/budget-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

describe('Budget hooks', () => {
  it('create, update, archive, restore and reorder show up in the list and refresh the totals keys (stories 10, 12, 30, 37)', async () => {
    const started = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: createMemoryClient,
      requestPersistence: () => Promise.resolve(),
      storage: createMemoryStorage(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
    if (started.kind !== 'ready') throw new Error('database did not start');
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const spy = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(
      () => ({
        list: useBudgets(),
        one: useBudget('b1' as BudgetId),
        create: useCreateBudget(),
        update: useUpdateBudget(),
        archive: useArchiveBudget(),
        unarchive: useUnarchiveBudget(),
        reorder: useReorderBudgets(),
      }),
      { wrapper: wrapperFor(started.database, queryClient) },
    );
    const b1 = testBudget({ id: 'b1' as BudgetId, name: 'One' });
    const b2 = testBudget({ id: 'b2' as BudgetId, name: 'Two' });

    await act(() => result.current.create.mutateAsync(b1));
    await act(() => result.current.create.mutateAsync(b2));
    await waitFor(() => {
      expect(result.current.list.data?.map((b) => b.id)).toEqual(['b1', 'b2']);
    });
    const keys = spy.mock.calls.map(([filters]) => filters?.queryKey);
    expect(keys).toContainEqual(['entries', 'budget-totals']);
    expect(keys).toContainEqual(['entries', 'budget-counted']);

    await act(() => result.current.update.mutateAsync({ ...b1, name: 'Renamed' }));
    await waitFor(() => {
      expect(result.current.one.data?.budget.name).toBe('Renamed');
    });

    await act(() => result.current.archive.mutateAsync(b1.id));
    await waitFor(() => {
      expect(result.current.list.data?.find((b) => b.id === 'b1')?.isArchived).toBe(true);
    });
    await act(() => result.current.unarchive.mutateAsync(b1.id));
    await waitFor(() => {
      expect(result.current.list.data?.find((b) => b.id === 'b1')?.isArchived).toBe(false);
    });

    const current = result.current.list.data ?? [];
    await act(() => result.current.reorder.mutateAsync({ current, orderedIds: [b2.id, b1.id] }));
    await waitFor(() => {
      expect(result.current.list.data?.map((b) => b.id)).toEqual(['b2', 'b1']);
    });
  });

  it('keys each write so changes stay in order', () => {
    const id = 'b1' as BudgetId;
    expect(saveKeys.budget(id)).toBe('budget:b1');
    expect(saveKeys.budgetAction('x')).toBe('budget-action:x');
    expect(saveKeys.budgetDelete(id)).toBe('budget-delete:b1');
    expect(saveKeys.budgetOrder).toBe('budgets:order');
  });
});
