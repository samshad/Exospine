import {
  type AmountBasis,
  type BookScope,
  type CurrencyTotals,
  currencyLookup,
  type EntryFilter,
  filteredTotals,
  isFilterActive,
  matchKeys,
  type NumberMarks,
  preTaxTotals,
  registryWithFallback,
  resolveNumberMarks,
} from '@/domain';
import {
  type InfiniteData,
  useInfiniteQuery,
  type UseInfiniteQueryResult,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import type { ReadClient } from '../client/db-client';
import { listBudgets } from '../repositories/budgets-repository';
import { listCustomCurrencies } from '../repositories/custom-currency-repository';
import type { FilterSqlContext } from '../repositories/entry-filter-sql';
import type { SortCursor } from '../repositories/entry-sort-sql';
import {
  currenciesInUse,
  type FilteredPage,
  listFilteredKeys,
  listFilteredPage,
} from '../repositories/filtered-entries';
import { filteredTotalGroups } from '../repositories/filtered-totals';
import type { ReportNarrowing } from '../repositories/report-narrowing-sql';
import { getFormattingSettings } from '../repositories/settings-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';
import { typedMarksKey, useTypedMarks } from './use-typed-marks';

/**
 * The one context builder every filtered read and the CSV export share; `narrowing` is the Custom or
 * Tax Report's. `typed` is the marks the filter's amounts are typed in (`useTypedMarks`): a caller
 * whose filter can hold a typed amount passes them. Without them it takes those of the database.
 */
export async function sqlContext(
  client: ReadClient,
  scope: BookScope,
  narrowing?: ReportNarrowing,
  typed?: NumberMarks,
): Promise<FilterSqlContext> {
  const [budgets, currencies, marks, custom] = await Promise.all([
    listBudgets(client),
    currenciesInUse(client),
    // Not read when given: a failed read of the settings must not fail the list.
    typed ?? getFormattingSettings(client).then(resolveNumberMarks),
    listCustomCurrencies(client),
  ]);
  const info = currencyLookup(registryWithFallback(custom));
  // Loaded on demand so the Entries screens never carry the report's SQL.
  const extra =
    narrowing === undefined
      ? null
      : (await import('../repositories/report-narrowing-sql')).reportNarrowingSql(narrowing);
  return { scope, budgets, info, currencies, marks, extra, loanCategory: narrowing !== undefined };
}

/** The filtered, sorted Entries of the Book scope, 200 at a time. Refreshed with every Entry write. */
export function useFilteredEntries(
  filter: EntryFilter,
  scope: BookScope,
  enabled = true,
  narrowing?: ReportNarrowing,
): UseInfiniteQueryResult<InfiniteData<FilteredPage, SortCursor | null>> {
  const { client } = useDatabase();
  const marks = useTypedMarks();
  return useInfiniteQuery({
    queryKey: [
      ...queryKeys.entriesFiltered(filter, scope, narrowing),
      ...typedMarksKey(marks, filter, narrowing),
    ],
    enabled,
    queryFn: async ({ pageParam }) => {
      const ctx = await sqlContext(client, scope, narrowing, marks);
      return listFilteredPage(client, filter, ctx, pageParam);
    },
    initialPageParam: null as SortCursor | null,
    getNextPageParam: (page) => page.next ?? undefined,
  });
}

/**
 * Income, Expense and Net per currency over every match; off while no search or filter is active.
 * Both bases come from one read: the key holds no basis, so a change of basis reads nothing.
 */
export function useFilteredTotals(
  filter: EntryFilter,
  scope: BookScope,
  enabled = true,
  basis: AmountBasis = 'full',
  narrowing?: ReportNarrowing,
): UseQueryResult<CurrencyTotals[]> {
  const { client } = useDatabase();
  const marks = useTypedMarks();
  return useQuery({
    queryKey: [
      ...queryKeys.entriesTotals(filter, scope, narrowing),
      ...typedMarksKey(marks, filter, narrowing),
    ],
    enabled: enabled && isFilterActive(filter, marks),
    queryFn: async () =>
      filteredTotalGroups(client, filter, await sqlContext(client, scope, narrowing, marks)),
    select: basis === 'pre-tax' ? preTaxTotals : filteredTotals,
  });
}

/**
 * Reads on demand the selection keys of every match, loaded or not: an Entry id, or
 * `transfer:<group>` once for a matched Transfer pair.
 */
export function useSelectAllKeys(): (filter: EntryFilter, scope: BookScope) => Promise<string[]> {
  const { client } = useDatabase();
  const marks = useTypedMarks();
  return useCallback(
    async (filter, scope) =>
      matchKeys(
        await listFilteredKeys(client, filter, await sqlContext(client, scope, undefined, marks)),
      ),
    [client, marks],
  );
}
