import {
  type AccountId,
  type BookScope,
  type CategoryId,
  type CurrencyCode,
  type CurrencyTotals,
  type EntryFilter,
  filteredTotals,
  WAITING_TYPES,
  type WaitingRange,
  type WaitingRanges,
} from '@/domain';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import {
  currenciesInUse,
  listFilteredKeys,
  listUsedInRange,
} from '../repositories/filtered-entries';
import { filteredTotalGroups } from '../repositories/filtered-totals';
import type { ReportNarrowing } from '../repositories/report-narrowing-sql';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';
import { sqlContext } from './use-filtered-entries';
import { typedMarksKey, useTypedMarks } from './use-typed-marks';

/** What Summary shows per currency: Realized money and the two waiting ranges. */
export interface SummaryTotals {
  readonly realized: CurrencyTotals[];
  readonly overdue: CurrencyTotals[];
  readonly dueLater: CurrencyTotals[];
}

/** How many Entries match the filter in the Book scope (the Ledger heading's N). */
export function useFilteredCount(
  filter: EntryFilter,
  scope: BookScope,
  enabled = true,
  narrowing?: ReportNarrowing,
): UseQueryResult<number> {
  const { client } = useDatabase();
  const marks = useTypedMarks();
  return useQuery({
    queryKey: [
      ...queryKeys.entriesCount(filter, scope, narrowing),
      ...typedMarksKey(marks, filter, narrowing),
    ],
    enabled,
    queryFn: async () =>
      (await listFilteredKeys(client, filter, await sqlContext(client, scope, narrowing, marks)))
        .length,
  });
}

/** Every currency some Entry uses, A to Z; refreshed with every Entry write. */
export function useCurrenciesInUse(): UseQueryResult<CurrencyCode[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.entriesCurrencies,
    queryFn: () => currenciesInUse(client),
  });
}

/**
 * Summary's Realized Income, Expense and Net plus the money waiting in each range, per currency,
 * all through `filteredTotalGroups`. A waiting read ignores the filter's dates (the Due date bounds
 * it) and takes Standard Entries only.
 */
export function useSummaryTotals(input: {
  filter: EntryFilter;
  scope: BookScope;
  waiting: WaitingRanges;
}): UseQueryResult<SummaryTotals> {
  const { client } = useDatabase();
  const { filter, scope, waiting } = input;
  return useQuery({
    queryKey: queryKeys.entriesSummary(filter, scope, waiting),
    queryFn: async () => {
      const ctx = await sqlContext(client, scope);
      const waitingFilter = { ...filter, from: null, to: null, types: WAITING_TYPES };
      const readWaiting = async (range: WaitingRange | null): Promise<CurrencyTotals[]> =>
        range === null
          ? []
          : filteredTotals(
              await filteredTotalGroups(client, waitingFilter, ctx, { waitingDue: range }),
            );
      // Tax payments stay: they join no figure, and Summary shows them on their own rows (#706).
      const groups = await filteredTotalGroups(client, filter, ctx);
      return {
        realized: filteredTotals(groups.filter((group) => group.kind !== 'balance-correction')),
        overdue: await readWaiting(waiting.overdue),
        dueLater: await readWaiting(waiting.dueLater),
      };
    },
  });
}

/** The Accounts and Categories with Posted Entries matching the filter, for the Summary chips. */
export function useUsedInRange(
  filter: EntryFilter,
  scope: BookScope,
): UseQueryResult<{ accountIds: AccountId[]; categoryIds: CategoryId[] }> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.entriesUsed(filter, scope),
    queryFn: async () => listUsedInRange(client, filter, await sqlContext(client, scope)),
  });
}
