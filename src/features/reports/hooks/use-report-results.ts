import {
  type ReportNarrowing,
  useAccounts,
  useBooks,
  useCategories,
  useFilteredEntries,
  useMainCurrency,
  useRecentlyDeleted,
  useReportTotals,
} from '@/db';
import {
  ALL_BOOKS_SCOPE,
  type CivilDate,
  type EntryFilter,
  mainCurrencyFirst,
  type ReportFilter,
} from '@/domain';
import { loadState, type RefetchableQuery } from '@/shared/lib/load-status';
import { nextPageLoader } from '@/shared/lib/next-page';

import type { ReportResultsData } from '../model/custom-report-data';
import { emptyLines, reportListItems } from './report-results';

/**
 * The Custom Report's results: the List read, the totals and the Recently Deleted bin (it only words
 * the deleted lines, but a failed read of it must not leave a blank forever). One status and one Retry
 * cover all three reads. The Categories are looked up through one Map built per render.
 */
export function useReportResults(
  entryFilter: EntryFilter,
  narrowing: ReportNarrowing,
  readable: boolean,
  today: CivilDate,
  shown: ReportFilter,
  /** Only the shown view reads: the List's Entries are read while the List is shown (O1). */
  listOn = true,
  /** The reads of another shown view, folded into the one status and Retry. */
  also: readonly RefetchableQuery[] = [],
  /** False while Compare is shown: its tiles are hidden and it reads its own totals. */
  totalsOn = true,
): ReportResultsData {
  const accounts = useAccounts();
  const categories = useCategories();
  const books = useBooks();
  const entries = useFilteredEntries(entryFilter, ALL_BOOKS_SCOPE, readable && listOn, narrowing);
  const totals = useReportTotals(entryFilter, narrowing, readable && totalsOn);
  const binned = useRecentlyDeleted();
  const main = useMainCurrency();
  const state = loadState([
    ...(listOn ? [entries] : []),
    ...also,
    ...(totalsOn ? [totals] : []),
    binned,
    main,
  ]);
  const accountList = accounts.data ?? [];
  const categoryList = categories.data ?? [];
  const bookList = books.data ?? [];
  const categoryById = new Map(categoryList.map((category) => [category.id, category]));
  const hasMore = entries.hasNextPage;
  const loaded = entries.data?.pages.flatMap((page) => page.entries) ?? [];
  return {
    status: state.status,
    onRetry: state.retry,
    totals: mainCurrencyFirst(totals.data ?? [], main.data),
    items: reportListItems(
      loaded,
      today,
      hasMore,
      accountList,
      categoryList,
      categoryById,
      main.data,
    ),
    books: bookList,
    hasMore,
    onMore: nextPageLoader(entries),
    empty: listOn && entries.data !== undefined && loaded.length === 0,
    emptyLines: emptyLines(shown, accountList, categoryList, bookList, binned.data ?? []),
  };
}
