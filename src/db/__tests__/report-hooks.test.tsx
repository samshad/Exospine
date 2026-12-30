import {
  type CategoryId,
  type CivilDate,
  type Entry,
  EMPTY_FILTER,
  type EntryFilter,
  type EntryId,
  type LoanId,
  type MinorUnits,
} from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { useSaveEntry } from '../hooks/use-entries';
import { useLoanTotals } from '../hooks/use-loans';
import { useFilteredCount, useSummaryTotals, useUsedInRange } from '../hooks/use-report-reads';
import { startDatabase } from '../startup/start-database';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { entrySeed } from '../testing/seeds';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

let writer: DbClient | null = null;
const day = (text: string) => text as CivilDate;
const ALL = { kind: 'all' } as const;
const MARCH: EntryFilter = { ...EMPTY_FILTER, from: day('2026-03-01'), to: day('2026-03-31') };
const LOAN = testLoan({ id: 'l1' as LoanId, principal: 50000 as MinorUnits });

/** A started database with the Groceries Category, the Loan and `entries`. */
async function startWith(entries: readonly Entry[]) {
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
  await writer?.transaction([
    ...categorySeed([testCategory({ id: 'cat-groceries' as CategoryId })]),
    loanStatement(LOAN),
    ...entrySeed(entries),
  ]);
  return started.database;
}

const scheduled = (id: string, occurredOn: string, dueOn: string, over: Partial<Entry> = {}) =>
  testEntry({
    id: id as EntryId,
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day(occurredOn),
    dueOn: day(dueOn),
    ...over,
  });

describe('report read hooks', () => {
  it('waiting reads go by the Due date, never the Entry date, and take Standard rows only', async () => {
    const database = await startWith([
      scheduled('feb', '2026-02-27', '2026-03-05', { amount: 1000 as MinorUnits }),
      scheduled('loan', '2026-03-02', '2026-03-20', { kind: 'loan-payment', loanId: LOAN.id }),
      scheduled('apr', '2026-03-03', '2026-04-02', { amount: 300 as MinorUnits }),
      scheduled('mar', '2026-03-25', '2026-03-25', { amount: 500 as MinorUnits }),
    ]);
    const waiting = {
      overdue: { from: day('2026-03-01'), to: day('2026-03-09') },
      dueLater: { from: day('2026-03-10'), to: day('2026-03-31') },
    };
    const { result } = renderHook(() => useSummaryTotals({ filter: MARCH, scope: ALL, waiting }), {
      wrapper: wrapperFor(database),
    });
    await waitFor(() => {
      expect(result.current.data).toMatchObject({
        realized: [],
        overdue: [{ expense: 1000 }],
        dueLater: [{ expense: 500 }],
      });
    });
  });

  it('refresh the count, the Summary totals and the as-of Loan totals on an Entry write', async () => {
    const database = await startWith([
      testEntry({
        id: 'p' as EntryId,
        occurredOn: day('2026-03-01'),
        kind: 'loan-principal',
        loanId: LOAN.id,
        categoryId: null,
        amount: 50000 as MinorUnits,
      }),
    ]);
    const waiting = { overdue: null, dueLater: null };
    const { result } = renderHook(
      () => ({
        count: useFilteredCount(MARCH, ALL),
        summary: useSummaryTotals({ filter: MARCH, scope: ALL, waiting }),
        used: useUsedInRange(MARCH, ALL),
        loans: useLoanTotals(ALL, day('2026-03-31')),
        save: useSaveEntry(),
      }),
      { wrapper: wrapperFor(database) },
    );
    await waitFor(() => {
      expect(result.current.count.data).toBe(1);
      expect(result.current.summary.data?.realized).toEqual([]);
      expect(result.current.loans.data?.[0]?.lent).toBe(50000);
    });
    const spend = testEntry({ id: 'e1' as EntryId, occurredOn: day('2026-03-05') });
    const payment = testEntry({
      id: 'e2' as EntryId,
      occurredOn: day('2026-03-06'),
      kind: 'loan-payment',
      loanId: LOAN.id,
      categoryId: null,
      amount: 100 as MinorUnits,
    });
    await act(async () => {
      await result.current.save.mutateAsync({ entry: spend, learned: null, next: [], isNew: true });
      await result.current.save.mutateAsync({
        entry: payment,
        learned: null,
        next: [],
        isNew: true,
      });
    });
    await waitFor(() => {
      expect(result.current.count.data).toBe(3);
      expect(result.current.summary.data?.realized[0]?.expense).toBe(1200);
      expect(result.current.used.data?.accountIds).toHaveLength(1);
      expect(result.current.loans.data?.[0]?.lent).toBe(49900);
    });
  });
});
