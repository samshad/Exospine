import {
  ALL_BOOKS_SCOPE,
  type BookId,
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type CurrencyCode,
  EMPTY_FILTER,
  type Entry,
  type EntryId,
  HOME_BOOK_ID,
  type MinorUnits,
  RETURN_ENTRY_KINDS,
} from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useSaveEntry } from '../hooks/use-entries';
import {
  useBreakdownGroups,
  useFirstPostedOn,
  useReportPostedSpan,
  useTrendGroups,
} from '../reports';
import type { ReportNarrowing } from '../reports';
import type { DbClient } from '../client/db-client';
import { startDatabase } from '../startup/start-database';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { testEntry, testTransferHalf } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { entrySeed } from '../testing/seeds';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

let writer: DbClient | null = null;
const day = (text: string) => text as CivilDate;
const NARROWING: ReportNarrowing = { bookIds: null, tax: { kind: 'any' }, taxRate: null };
// The same filter narrowed to Entries with tax: a key or a read that drops it shows the Entry.
const WITH_TAX: ReportNarrowing = { ...NARROWING, tax: { kind: 'with' } };

async function openStarted() {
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
  return {
    database: started.database,
    queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  };
}

describe('report view hooks', () => {
  it('refresh after an Entry write, and read nothing while disabled', async () => {
    const { database, queryClient } = await openStarted();
    const { result } = renderHook(
      () => ({
        breakdown: useBreakdownGroups(EMPTY_FILTER, NARROWING, true),
        days: useTrendGroups(EMPTY_FILTER, NARROWING, true, 'day'),
        months: useTrendGroups(EMPTY_FILTER, NARROWING, true, 'month'),
        span: useReportPostedSpan(
          { ...EMPTY_FILTER, from: day('2030-01-01'), to: day('2030-01-31') },
          NARROWING,
          true,
        ),
        first: useFirstPostedOn({
          kind: 'expense',
          currency: 'CAD' as CurrencyCode,
          to: day('2030-12-31'),
          scope: ALL_BOOKS_SCOPE,
        }),
        taxBreakdown: useBreakdownGroups(EMPTY_FILTER, WITH_TAX, true),
        taxMonths: useTrendGroups(EMPTY_FILTER, WITH_TAX, true, 'month'),
        taxSpan: useReportPostedSpan(EMPTY_FILTER, WITH_TAX, true),
        offBreakdown: useBreakdownGroups({ ...EMPTY_FILTER, search: 'off' }, NARROWING, false),
        offDays: useTrendGroups({ ...EMPTY_FILTER, search: 'off' }, NARROWING, false, 'day'),
        offSpan: useReportPostedSpan({ ...EMPTY_FILTER, search: 'off' }, NARROWING, false),
        create: useSaveEntry(),
      }),
      { wrapper: wrapperFor(database, queryClient) },
    );
    await waitFor(() => {
      expect(result.current.breakdown.data).toEqual([]);
      expect(result.current.days.data).toEqual([]);
      expect(result.current.months.data).toEqual([]);
      expect(result.current.span.data).toBeNull();
      expect(result.current.first.data).toBeNull();
    });
    expect(result.current.offBreakdown.fetchStatus).toBe('idle');
    expect(result.current.offDays.fetchStatus).toBe('idle');
    expect(result.current.offSpan.fetchStatus).toBe('idle');
    expect(result.current.offSpan.data).toBeUndefined();
    const entry: Entry = testEntry({
      accountId: DEFAULT_ACCOUNT_ID,
      occurredOn: day('2026-12-05'),
      amount: 700 as MinorUnits,
    });
    await act(() =>
      result.current.create.mutateAsync({ entry, learned: null, next: [], isNew: true }),
    );
    await waitFor(() => {
      expect(result.current.breakdown.data).toMatchObject([
        { month: '2026-12-01', amount: 700, hasTax: false, accountId: DEFAULT_ACCOUNT_ID },
      ]);
      expect(result.current.days.data).toMatchObject([{ on: '2026-12-05', amount: 700 }]);
      expect(result.current.months.data).toMatchObject([{ on: '2026-12-01', amount: 700 }]);
      // The report's dates are cleared (D43): the Entry is outside the dates the filter names.
      expect(result.current.span.data).toEqual({
        first: day('2026-12-05'),
        last: day('2026-12-05'),
      });
      expect(result.current.first.data).toBe('2026-12-05');
    });
    await waitFor(() => {
      expect(result.current.taxBreakdown.isFetching).toBe(false);
      expect(result.current.taxMonths.isFetching).toBe(false);
      expect(result.current.taxSpan.isFetching).toBe(false);
    });
    expect(result.current.taxBreakdown.data).toEqual([]);
    expect(result.current.taxMonths.data).toEqual([]);
    expect(result.current.taxSpan.data).toBeNull();
  });

  it('spans every Posted Entry of any Book and kind while nothing narrows it (N1)', async () => {
    const { database, queryClient } = await openStarted();
    await writer?.transaction([
      ...bookSeed([testBook({ id: 'biz' as BookId })]),
      ...entrySeed([
        testTransferHalf({
          id: 'move-out' as EntryId,
          bookId: 'biz' as BookId,
          occurredOn: day('2023-04-01'),
        }),
        testEntry({ occurredOn: day('2026-12-05') }),
        testEntry({
          id: 'gone-book' as EntryId,
          bookId: 'ghost' as BookId,
          occurredOn: day('2027-01-05'),
        }),
      ]),
    ]);
    const { result } = renderHook(
      () => ({
        all: useReportPostedSpan(EMPTY_FILTER, undefined, true),
        narrowed: useReportPostedSpan(
          EMPTY_FILTER,
          { ...NARROWING, bookIds: [HOME_BOOK_ID] },
          true,
        ),
      }),
      { wrapper: wrapperFor(database, queryClient) },
    );
    await waitFor(() => {
      expect(result.current.all.data).toEqual({
        first: day('2023-04-01'),
        last: day('2027-01-05'),
      });
      expect(result.current.narrowed.data).toEqual({
        first: day('2026-12-05'),
        last: day('2026-12-05'),
      });
    });
  });

  it('keeps two narrowings that differ only in kinds apart, each group with its Entry count', async () => {
    const { database, queryClient } = await openStarted();
    await writer?.transaction([
      loanStatement(testLoan()),
      ...entrySeed([
        testEntry(),
        testEntry({ id: 'entry-2' as EntryId }),
        loanRow('forgive', testLoan().id, 'loan-forgiveness', 800, {
          accountId: null,
          categoryId: 'cat-groceries' as CategoryId,
        }),
      ]),
    ]);
    const { result } = renderHook(
      () => ({
        everySideKind: useBreakdownGroups(EMPTY_FILTER, NARROWING, true),
        counted: useBreakdownGroups(
          EMPTY_FILTER,
          { ...NARROWING, kinds: RETURN_ENTRY_KINDS },
          true,
        ),
      }),
      { wrapper: wrapperFor(database, queryClient) },
    );
    await waitFor(() => {
      expect(result.current.everySideKind.data).toMatchObject([
        { kind: 'standard', count: 2 },
        { kind: 'loan-forgiveness', count: 1 },
      ]);
      expect(result.current.counted.data).toMatchObject([{ kind: 'standard', count: 2 }]);
    });
  });
});
