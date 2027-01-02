import {
  type AccountId,
  type BookId,
  type BudgetId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  EMPTY_FILTER,
  type EntryId,
  type ImportPlan,
  type MinorUnits,
  type UtcMillis,
} from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useAccounts } from '../hooks/use-accounts';
import { useBooks } from '../hooks/use-books';
import { useCreateBudget } from '../hooks/use-budget-writes';
import { useCategories } from '../hooks/use-categories';
import { useCsvExport } from '../hooks/use-csv-export';
import { useCsvImport, useImportContext } from '../hooks/use-csv-import';
import { useAccountSummaries } from '../hooks/use-account-stats';
import { startDatabase } from '../startup/start-database';
import { testBudget } from '../testing/budget-fixture';
import { testBook, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

const CAD = 'CAD' as CurrencyCode;
const aid = (s: string) => s as AccountId;
const bid = (s: string) => s as BookId;
const cid = (s: string) => s as CategoryId;
const eid = (s: string) => s as EntryId;
const day = (s: string) => s as CivilDate;
const minor = (n: number) => n as MinorUnits;
const ms = (n: number) => n as UtcMillis;

describe('CSV DB hooks', () => {
  it('useImportContext, useCsvImport, and useCsvExport work end-to-end and invalidate stats', async () => {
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
    const { database } = started;

    const wrapper = wrapperFor(database);

    const { result } = renderHook(
      () => ({
        ctx: useImportContext(),
        csvImport: useCsvImport(),
        csvExport: useCsvExport(),
        createBudget: useCreateBudget(),
        books: useBooks(),
        accounts: useAccounts(),
        categories: useCategories(),
        summaries: useAccountSummaries(),
      }),
      { wrapper },
    );

    await waitFor(() => {
      expect(result.current.ctx.data).toBeDefined();
    });

    const plan: ImportPlan = {
      format: 'v1',
      booksToCreate: [testBook({ id: bid('b-1'), name: 'Biz', kind: 'business' })],
      accountsToCreate: [
        {
          id: aid('a-1'),
          name: 'Chequing',
          type: 'checking',
          last4: null,
          currency: CAD,
          defaultBookId: bid('b-1'),
          colour: null,
          sortOrder: 0,
          isDefault: false,
          isClosed: false,
        },
      ],
      categoriesToCreate: [testCategory({ id: cid('c-1'), name: 'Sales', kind: 'income' })],
      attachmentsToSave: [],
      entriesToSave: [
        testEntry({
          id: eid('e-1'),
          accountId: aid('a-1'),
          categoryId: cid('c-1'),
          bookId: bid('b-1'),
          direction: 'inflow',
          amount: minor(5000),
          currency: CAD,
          occurredOn: day('2026-03-01'),
          createdAt: ms(100),
          updatedAt: ms(100),
        }),
      ],
      accountMappings: [],
      newCategories: [],
      newBooks: [],
      notes: [],
      skippedRows: [],
      possibleDuplicates: [],
      counts: {
        entriesToSave: 1,
        alreadyPresent: 0,
        intoClosedAccounts: 0,
        archivedCategories: 0,
        archivedBooks: 0,
        oneSidedTransfers: 0,
        rowsSkipped: 0,
        duplicatesSkipped: 0,
      },
      overrides: {},
      _base: {} as ImportPlan['_base'],
    };

    await act(() => result.current.csvImport.mutateAsync(plan));

    await waitFor(() => {
      expect(result.current.books.data?.map((b) => b.id)).toContain('b-1');
      expect(result.current.accounts.data?.map((a) => a.id)).toContain('a-1');
      expect(result.current.categories.data?.map((c) => c.id)).toContain('c-1');
      expect(result.current.summaries.data?.get(aid('a-1'))?.balance).toBe(5000);
      expect(result.current.ctx.data?.existingEntryIds.has('e-1')).toBe(true);
    });

    const exportedAll = await result.current.csvExport.exportAll();
    expect(exportedAll.count).toBe(1);
    expect(exportedAll.csv).toContain('e-1');

    const exportedFiltered = await result.current.csvExport.exportFiltered(EMPTY_FILTER, {
      kind: 'one',
      bookId: bid('b-1'),
    });
    expect(exportedFiltered.count).toBe(1);
    expect(exportedFiltered.csv).toContain('e-1');

    // The filtered export loads the Budgets, so a Budget filter reads them (CB8).
    const sales = testBudget({
      id: 'bud-sales' as BudgetId,
      bookId: bid('b-1'),
      side: 'income',
      includedCategoryIds: [cid('c-1')],
    });
    await act(() => result.current.createBudget.mutateAsync(sales));
    const scope = { kind: 'one', bookId: bid('b-1') } as const;
    const byBudget = await result.current.csvExport.exportFiltered(
      { ...EMPTY_FILTER, budgetIds: [sales.id] },
      scope,
    );
    expect(byBudget.count).toBe(1);
    const noBudget = await result.current.csvExport.exportFiltered(
      { ...EMPTY_FILTER, noBudget: true },
      scope,
    );
    expect(noBudget.count).toBe(0);
  });
});
