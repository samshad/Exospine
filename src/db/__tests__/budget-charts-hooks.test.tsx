import type { BudgetId, CategoryId, CivilDate, Entry } from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useBudgetCategoryTotals, useBudgetDayTotals } from '../budgets';
import { useCountedEntries } from '../hooks/use-counted-entries';
import { useSaveEntry } from '../hooks/use-entries';
import { startDatabase } from '../startup/start-database';
import { testBudget } from '../testing/budget-fixture';
import { testEntry } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

const PERIOD = { index: 0, from: '2026-12-01' as CivilDate, to: '2026-12-31' as CivilDate };
const NEXT = { from: '2027-01-01' as CivilDate, to: '2027-01-31' as CivilDate };

describe('Budget chart hooks', () => {
  it('refresh after an Entry write, and day totals come back in request order (stories 97, 99, 105)', async () => {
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
    const budget = testBudget({ id: 'b1' as BudgetId, startDate: '2026-12-01' as CivilDate });
    const { result } = renderHook(
      () => ({
        categories: useBudgetCategoryTotals(budget, PERIOD),
        days: useBudgetDayTotals(budget, [
          { window: NEXT, slice: null },
          { window: PERIOD, slice: null },
        ]),
        counted: useCountedEntries(budget, PERIOD, { category: null, sub: 'all' }),
        other: useCountedEntries(budget, PERIOD, { category: 'cat-x' as CategoryId, sub: 'all' }),
        create: useSaveEntry(),
      }),
      { wrapper: wrapperFor(started.database, queryClient) },
    );
    await waitFor(() => {
      expect(result.current.categories.data).toEqual([]);
      expect(result.current.days.map((d) => d.data)).toEqual([[], []]);
    });
    const entry: Entry = testEntry({
      occurredOn: '2026-12-05' as CivilDate,
      amount: 700 as never,
      categoryId: null,
    });
    await act(() =>
      result.current.create.mutateAsync({ entry, learned: null, next: [], isNew: true }),
    );
    await waitFor(() => {
      expect(result.current.categories.data?.[0]?.total).toBe(700);
      expect(result.current.days[0]?.data).toEqual([]);
      expect(result.current.days[1]?.data).toEqual([{ day: '2026-12-05', entries: 1, total: 700 }]);
      expect(result.current.counted.data?.pages[0]?.entries).toHaveLength(1);
      // The slice is in the key: another Category's list stays its own.
      expect(result.current.other.data?.pages[0]?.entries).toEqual([]);
    });
  });
});
