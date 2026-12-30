import {
  ALL_BOOKS_SCOPE,
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type CurrencyCode,
  type Entry,
  type MinorUnits,
} from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useSaveEntry } from '../hooks/use-entries';
import {
  useAccountFirstCount,
  useAccountYearGroups,
  useCategoryReportGroups,
  useFirstPostedOn,
} from '../reports';
import type { DbClient } from '../client/db-client';
import { startDatabase } from '../startup/start-database';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { entrySeed } from '../testing/seeds';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

let writer: DbClient | null = null;
const day = (text: string) => text as CivilDate;
const cad = 'CAD' as CurrencyCode;

/** A started database holding the Category "cat-groceries". */
async function startLedger() {
  const started = await startDatabase({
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
  if (started.kind !== 'ready') throw new Error('database did not start');
  await writer?.transaction(categorySeed([testCategory({ id: 'cat-groceries' as CategoryId })]));
  return started;
}

describe('report history hooks', () => {
  it('move the Account Year by all of a loan payment, not by its interest alone', async () => {
    const started = await startLedger();
    const payment = testEntry({
      kind: 'loan-payment',
      loanId: 'l1',
      occurredOn: day('2026-12-05'),
      amount: 88000 as MinorUnits,
      loanInterestAmount: 4667 as MinorUnits,
    });
    await writer?.transaction(entrySeed([payment]));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () => useAccountYearGroups(DEFAULT_ACCOUNT_ID, day('2026-12-31')),
      { wrapper: wrapperFor(started.database, queryClient) },
    );
    await waitFor(() => {
      expect(result.current.data).toMatchObject([
        { month: '2026-12-01', direction: 'outflow', amount: 88000 },
      ]);
    });
  });

  it('refresh after an Entry write, and stay off while their input is null', async () => {
    const started = await startLedger();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const window = {
      kind: 'expense' as const,
      from: day('2026-01-01'),
      to: day('2026-12-31'),
      scope: ALL_BOOKS_SCOPE,
    };
    const { result } = renderHook(
      () => ({
        year: useAccountYearGroups(DEFAULT_ACCOUNT_ID, day('2026-12-31')),
        categories: useCategoryReportGroups(window),
        first: useFirstPostedOn({
          kind: 'expense',
          currency: cad,
          to: day('2026-12-31'),
          scope: ALL_BOOKS_SCOPE,
        }),
        offYear: useAccountYearGroups(null, day('2026-12-31')),
        offCategories: useCategoryReportGroups(null),
        offFirst: useFirstPostedOn(null),
        count: useAccountFirstCount(DEFAULT_ACCOUNT_ID, day('2026-12-31')),
        offCount: useAccountFirstCount(null, day('2026-12-31')),
        create: useSaveEntry(),
      }),
      { wrapper: wrapperFor(started.database, queryClient) },
    );
    await waitFor(() => {
      expect(result.current.year.data).toEqual([]);
      expect(result.current.categories.data).toEqual([]);
      expect(result.current.first.data).toBeNull();
    });
    expect(result.current.offYear.fetchStatus).toBe('idle');
    expect(result.current.offCategories.fetchStatus).toBe('idle');
    expect(result.current.offFirst.fetchStatus).toBe('idle');
    const entry: Entry = testEntry({
      occurredOn: day('2026-12-05'),
      amount: 700 as MinorUnits,
    });
    await act(() =>
      result.current.create.mutateAsync({ entry, learned: null, next: [], isNew: true }),
    );
    await waitFor(() => {
      expect(result.current.year.data).toMatchObject([{ month: '2026-12-01', amount: 700 }]);
      expect(result.current.categories.data).toMatchObject([
        { month: '2026-12-01', amount: 700, count: 1 },
      ]);
      expect(result.current.first.data).toBe('2026-12-05');
    });
    expect(result.current.offCount.fetchStatus).toBe('idle');
    expect(result.current.count.data).toBeNull();
    const correction: Entry = testEntry({
      id: 'fix' as Entry['id'],
      kind: 'balance-correction',
      categoryId: null,
      direction: 'inflow',
      occurredOn: day('2026-12-06'),
      amount: 900 as MinorUnits,
    });
    await act(() =>
      result.current.create.mutateAsync({
        entry: correction,
        learned: null,
        next: [],
        isNew: true,
      }),
    );
    await waitFor(() => {
      expect(result.current.count.data).toEqual({ on: '2026-12-06', amount: 900 });
    });
  });
});
