import type { BudgetId, CivilDate, Entry } from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useBudgetTotals, useBudgetTotalsList } from '../hooks/use-budget-totals';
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

describe('Budget totals hooks', () => {
  it('read totals and counted Entries, and refresh when an Entry is saved (story 40)', async () => {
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
        one: useBudgetTotals(budget, PERIOD),
        list: useBudgetTotalsList([budget], '2026-12-15' as CivilDate),
        counted: useCountedEntries(budget, PERIOD),
        create: useSaveEntry(),
      }),
      { wrapper: wrapperFor(started.database, queryClient) },
    );
    await waitFor(() => {
      expect(result.current.one.data).toEqual({ realized: 0, scheduled: 0 });
    });
    const entry: Entry = testEntry({ occurredOn: '2026-12-05' as CivilDate, amount: 700 as never });
    await act(() =>
      result.current.create.mutateAsync({ entry, learned: null, next: [], isNew: true }),
    );
    await waitFor(() => {
      expect(result.current.one.data?.realized).toBe(700);
      expect(result.current.list[0]?.data?.realized).toBe(700);
      expect(result.current.counted.data?.pages[0]?.entries).toHaveLength(1);
    });
  });
});
