import {
  type Account,
  type Book,
  type Budget,
  type BuildImportPlanInput,
  type Category,
  type Goal,
  type CurrencyCode,
  type ImportPlan,
} from '@/domain';
import { type UseMutationResult, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import type { DbError } from '../client/db-client';
import { type RefusedCode, RefusedWriteError } from '../client/refused-write-error';
import {
  buildCsvImportStatements,
  listExistingEntryIds,
  listSavedEntryFacts,
  listSavedTransferHalves,
} from '../repositories/csv-import-repository';
import { saveKeys } from '../save/save-keys';
import { useDatabase } from './database-context';
import { type PlannedWrite, voidWrite } from './planned-write';
import { queryKeys } from './query-keys';
import { useReadThenWrite } from './read-then-write';
import { useAccounts } from './use-accounts';
import { useBooks } from './use-books';
import { useBudgets } from './use-budgets';
import { useCategories } from './use-categories';
import { useArchivedGoals, useGoals } from './use-goals';
import { useMainCurrency } from './use-main-currency';

export interface CsvImportContext {
  readonly existingBooks: readonly Book[];
  readonly existingAccounts: readonly Account[];
  readonly existingCategories: readonly Category[];
  readonly existingEntryIds: ReadonlySet<string>;
  readonly existingTransferHalves: NonNullable<BuildImportPlanInput['existingTransferHalves']>;
  readonly existingEntryFacts: NonNullable<BuildImportPlanInput['existingEntryFacts']>;
  readonly existingBudgets: readonly Budget[];
  readonly existingGoals: readonly Goal[];
  readonly mainCurrency: CurrencyCode | null;
}

export interface CsvImportContextResult {
  readonly data: CsvImportContext | undefined;
  readonly isLoading: boolean;
  readonly error: DbError | Error | null;
  /** Reads the saved data of a plan anew; resolves when the read has ended, well or not. */
  readonly readAgain: () => Promise<unknown>;
}

/** Loads Books, Accounts (incl. Closed), Categories, Budgets, Goals (archived too), Entry IDs, and Main Currency for CSV import planning. */
export function useImportContext(): CsvImportContextResult {
  const { client } = useDatabase();
  const queryClient = useQueryClient();
  const books = useBooks();
  const accounts = useAccounts();
  const categories = useCategories();
  const budgets = useBudgets();
  const goals = useGoals();
  const archivedGoals = useArchivedGoals();
  const mainCurrency = useMainCurrency();
  // One stable list while both queries hold the same data: the import page memoizes its plan on it.
  const allGoals = useMemo(
    () =>
      goals.data === undefined || archivedGoals.data === undefined
        ? undefined
        : [...goals.data, ...archivedGoals.data],
    [goals.data, archivedGoals.data],
  );
  // One read, so a plan never sees new ids beside old Transfer halves.
  const savedEntries = useQuery({
    queryKey: [...queryKeys.entries, 'import'] as const,
    queryFn: async () => {
      const [ids, transferHalves, facts] = await Promise.all([
        listExistingEntryIds(client),
        listSavedTransferHalves(client),
        listSavedEntryFacts(client),
      ]);
      return { ids, transferHalves, facts };
    },
  });

  const isLoading =
    books.isLoading ||
    accounts.isLoading ||
    categories.isLoading ||
    budgets.isLoading ||
    goals.isLoading ||
    archivedGoals.isLoading ||
    mainCurrency.isLoading ||
    savedEntries.isLoading;

  const error =
    books.error ??
    accounts.error ??
    categories.error ??
    budgets.error ??
    goals.error ??
    archivedGoals.error ??
    mainCurrency.error ??
    savedEntries.error ??
    null;

  const data =
    books.data !== undefined &&
    accounts.data !== undefined &&
    categories.data !== undefined &&
    budgets.data !== undefined &&
    allGoals !== undefined &&
    mainCurrency.data !== undefined &&
    savedEntries.data !== undefined
      ? {
          existingBooks: books.data,
          existingAccounts: accounts.data,
          existingCategories: categories.data,
          existingEntryIds: savedEntries.data.ids,
          existingTransferHalves: savedEntries.data.transferHalves,
          existingEntryFacts: savedEntries.data.facts,
          existingBudgets: budgets.data,
          existingGoals: allGoals,
          mainCurrency: mainCurrency.data,
        }
      : undefined;

  const readAgain = useCallback(
    () =>
      Promise.all(
        [
          queryKeys.books,
          queryKeys.accounts,
          queryKeys.categories,
          queryKeys.entries,
          queryKeys.budgets,
          queryKeys.goals,
          queryKeys.mainCurrency,
          queryKeys.customCurrencies,
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
    [queryClient],
  );

  return { data, isLoading, error, readAgain };
}

/**
 * Commits an ImportPlan in one atomic SaveTracker transaction and refreshes all ledger queries.
 * Asks first when its Entries would change a filed return, judged with what the file adds.
 * `refusedCode` says which rule the last import broke, if it was refused for one.
 */
export function useCsvImport(): UseMutationResult<void, DbError, ImportPlan> & {
  readonly refusedCode: RefusedCode | null;
} {
  const mutation = useReadThenWrite(
    (_client, plan: ImportPlan, now) =>
      Promise.resolve<PlannedWrite<void>>({
        ...voidWrite(saveKeys.csvImport, buildCsvImportStatements(plan, now)),
        filed: {
          verb: 'import',
          before: [],
          after: plan.entriesToSave,
          total: plan.entriesToSave.length,
          books: plan.booksToCreate,
          categories: plan.categoriesToCreate,
        },
      }),
    [queryKeys.books, queryKeys.accounts, queryKeys.categories, queryKeys.entries],
  );
  const failure: unknown = mutation.error;
  const refusedCode = failure instanceof RefusedWriteError ? failure.refused.code : null;
  return { ...mutation, refusedCode };
}
