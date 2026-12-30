import type { BudgetId, BudgetLimit, CategoryId, MinorUnits } from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  useConvertAllLimits,
  useRemoveLimit,
  useUpsertLimit,
} from '../hooks/use-budget-limit-writes';
import { useBudget } from '../hooks/use-budgets';
import { useCreateBudget } from '../hooks/use-budget-writes';
import { startDatabase } from '../startup/start-database';
import { testBudget } from '../testing/budget-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

describe('Category Limit hooks', () => {
  it('set, convert and remove show up in the Budget read (stories 71-73)', async () => {
    const db = await createMemoryClient();
    const started = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: () => Promise.resolve(db),
      requestPersistence: () => Promise.resolve(),
      storage: createMemoryStorage(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
    if (started.kind !== 'ready') throw new Error('database did not start');
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const id = 'b1' as BudgetId;
    const { result } = renderHook(
      () => ({
        one: useBudget(id),
        create: useCreateBudget(),
        upsert: useUpsertLimit(),
        remove: useRemoveLimit(),
        convert: useConvertAllLimits(),
      }),
      { wrapper: wrapperFor(started.database, queryClient) },
    );
    const budget = testBudget({ id, amount: 10000 as MinorUnits });
    const food = 'food' as CategoryId;
    const limit: BudgetLimit = {
      budgetId: id,
      categoryId: food,
      limitAmount: 2500 as MinorUnits,
      limitShare: null,
    };
    await act(() => result.current.create.mutateAsync(budget));
    await db.transaction(categorySeed([testCategory({ id: food, name: 'Food' })]));
    await act(() => result.current.upsert.mutateAsync(limit));
    await waitFor(() => {
      expect(result.current.one.data?.limits).toEqual([limit]);
    });

    await act(() => result.current.convert.mutateAsync({ budgetId: id, toMode: 'percentage' }));
    await waitFor(() => {
      expect(result.current.one.data?.budget.limitMode).toBe('percentage');
    });
    expect(result.current.one.data?.limits).toEqual([
      { ...limit, limitAmount: null, limitShare: 2500 },
    ]);

    await act(() => result.current.remove.mutateAsync({ budgetId: id, categoryId: food }));
    await waitFor(() => {
      expect(result.current.one.data?.limits).toEqual([]);
    });
  });
});
