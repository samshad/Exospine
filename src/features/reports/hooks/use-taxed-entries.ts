import { refundTagLabel } from '@/components/domain/loan-tag';
import { useFormatting } from '@/components/domain/formatting-context';
import { useFilteredEntries } from '@/db';
import { taxReportNarrowing, useFilteredCount } from '@/db/reports';
import {
  ALL_BOOKS_SCOPE,
  type Book,
  type Category,
  namedEntryBuilder,
  type Entry,
  type EntryFilter,
  isRefund,
  type TaxBookPick,
  toCountableEntry,
} from '@/domain';
import type { RefetchableQuery } from '@/shared/lib/load-status';
import { nextPageLoader } from '@/shared/lib/next-page';

import { taxBreakdownNames } from '../model/tax-report-breakdowns';
import { type TaxedEntriesData, taxedCountText, taxedEntryRow } from '../model/taxed-entry-row';

interface Input {
  /** The period, and any extra filters on the page. */
  readonly filter: EntryFilter;
  readonly pick: TaxBookPick | null;
  readonly books: readonly Book[];
  readonly categories: readonly Category[];
  readonly enabled: boolean;
}

interface TaxedEntriesState {
  /** For the page's load state and its Retry; none while switched off. */
  readonly reads: readonly RefetchableQuery[];
  /** Null while a read has no data, and when nothing is taxed. */
  readonly list: TaxedEntriesData | null;
}

/** The Entries with tax in them, newest first, 200 a page, and how many there are. */
export function useTaxedEntries(input: Input): TaxedEntriesState {
  const { filter, pick, books, categories } = input;
  const enabled = input.enabled && pick !== null;
  const narrowing = taxReportNarrowing(pick ?? 'all', books, 'taxed');
  const entries = useFilteredEntries(filter, ALL_BOOKS_SCOPE, enabled, narrowing);
  const count = useFilteredCount(filter, ALL_BOOKS_SCOPE, enabled, narrowing);
  const { settings, marks, findCurrency } = useFormatting();
  // Made before the early return, so that the start and end of every read draw again.
  const onMore = nextPageLoader(entries);
  // A next page that fails leaves the page as it is: the end of the list says so.
  const moreFailed = entries.isFetchNextPageError;
  const loaded = moreFailed
    ? { isError: false, isSuccess: true, refetch: entries.refetch }
    : entries;
  const reads = enabled ? [loaded, count] : [];
  if (entries.data === undefined || count.data === undefined || count.data === 0) {
    return { reads, list: null };
  }

  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const names = taxBreakdownNames(categories, books, marks);
  const named = namedEntryBuilder([], categories);
  const rowOf = (entry: Entry) => {
    const category = entry.categoryId === null ? undefined : categoryById.get(entry.categoryId);
    const categoryKind = category?.kind ?? null;
    return taxedEntryRow(entry, {
      categoryName: named(entry).categoryName,
      categoryKind,
      refundBadge: isRefund(toCountableEntry(entry, categoryKind))
        ? refundTagLabel(entry, categoryKind)
        : null,
      names,
      settings,
      findCurrency,
    });
  };
  return {
    reads,
    list: {
      countText: taxedCountText(count.data, marks),
      rows: entries.data.pages.flatMap((page) => page.entries).map(rowOf),
      hasMore: entries.hasNextPage,
      moreFailed,
      onMore,
    },
  };
}
