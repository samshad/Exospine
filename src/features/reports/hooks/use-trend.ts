import { useFormatting } from '@/components/domain';
import { type ReportNarrowing, useMainCurrency, useReportPostedSpan, useTrendGroups } from '@/db';
import {
  type CivilDate,
  type DateRange,
  effectiveShowBy,
  effectiveTrendMode,
  type EntryFilter,
  encodeTrendCsv,
  mainCurrencyFirst,
  type Period,
  type ReportViewSettings,
  trendBlocks,
  trendBuckets,
  trendRange,
  trendReadSplit,
  trendSize,
} from '@/domain';
import type { RefetchableQuery } from '@/shared/lib/load-status';

import {
  showByOptions,
  type TrendData,
  trendModeOptions,
  trendTooLarge,
} from '../model/trend-view';

export interface TrendRead {
  /** Every read the charts need, for the screen's one status. */
  readonly reads: readonly RefetchableQuery[];
  readonly data: TrendData;
  /** The file's text; null when there is no row to write. */
  readonly csvRows: string | null;
  /** Read and loaded, and no Posted Entry falls in the range. */
  readonly empty: boolean;
}

/**
 * Trend's reads (rule 15): the Posted sums split by day or month (the split the size needs), and for
 * All time the first and last Posted dates, which bound the range (D43). The buckets, one block per
 * currency and the file come from the domain; only while Trend is shown.
 */
export function useTrend(input: {
  entryFilter: EntryFilter;
  narrowing: ReportNarrowing;
  enabled: boolean;
  settings: ReportViewSettings;
  taxOn: boolean;
  resolved: Period;
  today: CivilDate;
  weekStart: number;
}): TrendRead {
  const { entryFilter, narrowing, enabled, settings, taxOn, resolved, today, weekStart } = input;
  const { findCurrency } = useFormatting();
  const main = useMainCurrency();
  const allTime = resolved.kind === 'all-time';
  const span = useReportPostedSpan(entryFilter, narrowing, enabled && allTime);
  const range = trendRange(resolved, span.data?.first ?? null, span.data?.last ?? null, today);
  // The controls need a range before All time's is known: a day stands in until it is read.
  const shownRange: DateRange = range ?? { from: today, to: today };
  const size = trendSize(settings.showBy, shownRange, weekStart);
  const groups = useTrendGroups(
    entryFilter,
    narrowing,
    enabled && range !== null,
    trendReadSplit(size),
  );
  const buckets = range === null ? [] : trendBuckets(range, size, weekStart);
  const blocks = trendBlocks(groups.data ?? [], buckets);
  const mode = effectiveTrendMode(settings.trendMode, taxOn);
  const loaded = allTime ? span.data !== undefined : true;
  return {
    reads: [...(allTime ? [span] : []), ...(range === null ? [] : [groups]), main],
    data: {
      mode,
      modes: trendModeOptions(taxOn),
      showBy: effectiveShowBy(settings.showBy, shownRange, weekStart),
      showByOptions: showByOptions(shownRange, weekStart),
      size,
      // Only the screen puts the Main Currency first; the CSV file keeps its own order.
      blocks: mainCurrencyFirst(blocks, main.data),
      tooLarge: trendTooLarge(blocks, mode),
    },
    csvRows: blocks.length === 0 ? null : encodeTrendCsv(blocks, { mode, info: findCurrency }),
    empty: loaded && (range === null || (groups.data !== undefined && blocks.length === 0)),
  };
}
