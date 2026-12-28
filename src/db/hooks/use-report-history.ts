import {
  ALL_BOOKS_SCOPE,
  type AccountFirstCount,
  type AccountId,
  type BookScope,
  type CategoryKind,
  type CategoryMonthGroup,
  type CivilDate,
  type CurrencyCode,
  EMPTY_FILTER,
  type EntryFilter,
  type MonthTotalsGroup,
  type TaxTotalsGroup,
  type TrendGroup,
  type TrendReadSplit,
} from '@/domain';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { ReadClient } from '../client/db-client';
import { getAccountFirstCount } from '../repositories/account-stats-repository';
import type { FilterSqlContext } from '../repositories/entry-filter-sql';
import {
  filteredBreakdownGroups,
  filteredCategoryMonthGroups,
  filteredDayTotalGroups,
  filteredMonthTotalGroups,
  firstPostedOn,
  postedSpan,
  type PostedSpan,
} from '../repositories/filtered-totals';
import type { ReportNarrowing } from '../repositories/report-narrowing-sql';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';
import { sqlContext } from './use-filtered-entries';
import { typedMarksKey, useTypedMarks } from './use-typed-marks';

/** What a Category report reads: the Side, the months and the Book scope. */
interface CategoryWindow {
  readonly kind: CategoryKind;
  readonly from: CivilDate;
  readonly to: CivilDate;
  readonly scope: BookScope;
}

type Key = (
  filter: EntryFilter,
  scope: BookScope,
  narrowing?: ReportNarrowing,
) => readonly unknown[];
type Read<T> = (client: ReadClient, f: EntryFilter, ctx: FilterSqlContext) => Promise<T>;

/** One report read of a filter in a Book scope, through `sqlContext`; off until `enabled`. */
function useHistoryRead<T>(
  key: Key,
  read: Read<T>,
  input: {
    filter: EntryFilter;
    scope: BookScope;
    enabled: boolean;
    narrowing?: ReportNarrowing | undefined;
  },
): UseQueryResult<T> {
  const { client } = useDatabase();
  const marks = useTypedMarks();
  const { filter, scope, enabled, narrowing } = input;
  return useQuery({
    queryKey: [...key(filter, scope, narrowing), ...typedMarksKey(marks, filter, narrowing)],
    enabled,
    queryFn: async () => read(client, filter, await sqlContext(client, scope, narrowing, marks)),
  });
}

/** A balance moves by all that moved, not by the counted amount. */
const readAccountYear: Read<MonthTotalsGroup[]> = (client, f, ctx) =>
  filteredMonthTotalGroups(client, f, ctx, { amounts: 'full' });

/**
 * Every Posted sum of one Account up to `to` (null: with no end), split by month, in every Book (an
 * Account's balance has no Book). Off while there is no Account. `e.account_id` matches each
 * Transfer half on its own Account.
 */
export function useAccountYearGroups(
  accountId: AccountId | null,
  to: CivilDate | null,
): UseQueryResult<MonthTotalsGroup[]> {
  const filter: EntryFilter = {
    ...EMPTY_FILTER,
    accountIds: accountId === null ? [] : [accountId],
    to,
  };
  return useHistoryRead(queryKeys.entriesMonthGroups, readAccountYear, {
    filter,
    scope: ALL_BOOKS_SCOPE,
    enabled: accountId !== null,
  });
}

/**
 * One Account's first counted day up to `today` and what it found, or null with none. Off while
 * there is no Account. A new day asks again, with the same Account's figure kept meanwhile.
 */
export function useAccountFirstCount(
  accountId: AccountId | null,
  today: CivilDate,
): UseQueryResult<AccountFirstCount | null> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.entriesFirstCount(accountId, today),
    enabled: accountId !== null,
    placeholderData: (previous, query) => (query?.queryKey[2] === accountId ? previous : undefined),
    queryFn: async () =>
      accountId === null ? null : getAccountFirstCount(client, accountId, today),
  });
}

/** Posted sums of one Side split by month, Category and Subcategory over `from` to `to`. Off while input is null. */
export function useCategoryReportGroups(
  input: CategoryWindow | null,
): UseQueryResult<CategoryMonthGroup[]> {
  const filter: EntryFilter = {
    ...EMPTY_FILTER,
    side: input?.kind ?? 'all',
    from: input?.from ?? null,
    to: input?.to ?? null,
  };
  return useHistoryRead(queryKeys.entriesCategoryMonths, filteredCategoryMonthGroups, {
    filter,
    scope: input?.scope ?? ALL_BOOKS_SCOPE,
    enabled: input !== null,
  });
}

/** The date of the first Posted Standard Entry of a Side and currency up to `to`, or null. Off while input is null. */
export function useFirstPostedOn(
  input: {
    readonly kind: CategoryKind;
    readonly currency: CurrencyCode;
    readonly to: CivilDate;
    readonly scope: BookScope;
  } | null,
): UseQueryResult<CivilDate | null> {
  const filter: EntryFilter = {
    ...EMPTY_FILTER,
    types: ['normal'],
    side: input?.kind ?? 'all',
    currencies: input === null ? [] : [input.currency],
    to: input?.to ?? null,
  };
  return useHistoryRead(queryKeys.entriesFirstPosted, firstPostedOn, {
    filter,
    scope: input?.scope ?? ALL_BOOKS_SCOPE,
    enabled: input !== null,
  });
}

const readTrendDays: Read<TrendGroup[]> = async (client, f, ctx) =>
  (await filteredDayTotalGroups(client, f, ctx)).map((group) => ({ ...group, on: group.day }));
const readTrendMonths: Read<TrendGroup[]> = async (client, f, ctx) =>
  (await filteredMonthTotalGroups(client, f, ctx)).map((group) => ({ ...group, on: group.month }));

/**
 * A report's Posted sums split by month, Category, Subcategory, Account, Book and tax, with the Entry
 * count, for Breakdown and the Tax Report.
 */
export function useBreakdownGroups(
  filter: EntryFilter,
  narrowing: ReportNarrowing,
  enabled: boolean,
): UseQueryResult<TaxTotalsGroup[]> {
  return useHistoryRead(queryKeys.reportBreakdown, filteredBreakdownGroups, {
    filter,
    scope: ALL_BOOKS_SCOPE,
    enabled,
    narrowing,
  });
}

/** A report's Posted sums split by day or by month (dated on its first day), for Trend. */
export function useTrendGroups(
  filter: EntryFilter,
  narrowing: ReportNarrowing,
  enabled: boolean,
  split: TrendReadSplit,
): UseQueryResult<TrendGroup[]> {
  return useHistoryRead(
    (f, scope, n) => queryKeys.reportTrend(split, f, scope, n),
    split === 'day' ? readTrendDays : readTrendMonths,
    { filter, scope: ALL_BOOKS_SCOPE, enabled, narrowing },
  );
}

/**
 * The first and last Posted date of a report's Entries with its dates cleared (All time, D43), or
 * null. With no narrowing it counts every Posted Entry of any Book and kind.
 */
export function useReportPostedSpan(
  filter: EntryFilter,
  narrowing: ReportNarrowing | undefined,
  enabled: boolean,
): UseQueryResult<PostedSpan | null> {
  return useHistoryRead(queryKeys.entriesFirstPosted, postedSpan, {
    filter: { ...filter, from: null, to: null },
    scope: ALL_BOOKS_SCOPE,
    enabled,
    narrowing,
  });
}
