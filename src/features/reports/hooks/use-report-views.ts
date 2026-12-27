import type { ReportNarrowing } from '@/db';
import {
  type Book,
  type CivilDate,
  type CompareFileSides,
  effectiveBreakdown,
  type EntryFilter,
  type Period,
  type ReportFilter,
  type ReportPeriodContext,
  reportTotalsTooLarge,
  type ReportViewSettings,
} from '@/domain';

import { breakdownTooLarge } from '../model/breakdown-view';
import type { ReportResultsData } from '../model/custom-report-data';
import type { ReportViewsData } from '../model/report-view-options';
import { useBreakdown } from './use-breakdown';
import { useCompare } from './use-compare';
import { useReportResults } from './use-report-results';
import { useTrend } from './use-trend';

/**
 * What the shown view reads and shows: List = the List read, totals and the bin; Breakdown = its
 * groups, totals and the bin; Compare = both sides' totals and the bin; Trend = its groups, the
 * Posted span (All time only), totals and the bin. Each has its one status and Retry; the other
 * views' reads stay off, so a failed List read never shows over Breakdown. `csvRows` is the shown
 * view's file (null for the List); `compareSides` names Compare's two sides for the file name.
 */
export function useReportViews(input: {
  entryFilter: EntryFilter;
  narrowing: ReportNarrowing;
  readable: boolean;
  today: CivilDate;
  shown: ReportFilter;
  settings: ReportViewSettings;
  taxOn: boolean;
  onView: (next: ReportViewSettings) => void;
  /** What Compare and Trend read with: the filter as every read sees it, its period, Books and period context. */
  readContext: {
    effective: ReportFilter;
    resolved: Period;
    books: readonly Book[];
    periodCtx: Omit<ReportPeriodContext, 'today'>;
  };
}): {
  results: ReportResultsData;
  views: ReportViewsData;
  csvRows: string | null;
  compareSides: CompareFileSides | null;
} {
  const { entryFilter, narrowing, readable, today, shown, settings, taxOn, onView } = input;
  const view = settings.view;
  const listOn = view === 'list';
  const breakdownOn = view === 'breakdown';
  const compareOn = view === 'compare';
  const trendOn = view === 'trend';
  const breakdown = useBreakdown(entryFilter, narrowing, readable && breakdownOn, settings, taxOn);
  const compare = useCompare({
    ...input.readContext,
    settings,
    taxOn,
    today,
    enabled: readable && compareOn,
  });
  const trend = useTrend({
    entryFilter,
    narrowing,
    enabled: readable && trendOn,
    settings,
    taxOn,
    resolved: input.readContext.resolved,
    today,
    weekStart: input.readContext.periodCtx.weekStart,
  });
  const reads = {
    list: [],
    breakdown: breakdown.reads,
    compare: compare.reads,
    trend: trend.reads,
  }[view];
  const results = useReportResults(
    entryFilter,
    narrowing,
    readable,
    today,
    // Book vs Book reads its two sides, not the filter's Books, so no empty line may name those.
    compareOn && compare.data.kind === 'books' ? { ...shown, books: [] } : shown,
    listOn,
    reads,
    !compareOn,
  );
  const keys = effectiveBreakdown(settings, taxOn);
  const empty = {
    list: results.empty,
    breakdown: breakdown.empty,
    compare: compare.empty,
    trend: trend.empty,
  }[view];
  const totalsFit = !reportTotalsTooLarge(results.totals);
  return {
    results: { ...results, empty },
    views: {
      shown: view,
      settings,
      groupBy: keys.groupBy,
      thenBy: keys.thenBy,
      taxOn,
      blocks: breakdown.blocks,
      label: breakdown.label,
      rowNotice:
        totalsFit &&
        ((breakdownOn && breakdownTooLarge(breakdown.blocks)) || (trendOn && trend.data.tooLarge)),
      compare: compareOn ? compare.data : null,
      trend: trendOn ? trend.data : null,
      onView,
    },
    csvRows: {
      list: null,
      breakdown: breakdown.csvRows,
      compare: compare.csvRows,
      trend: trend.csvRows,
    }[view],
    compareSides: compareOn ? compare.fileSides : null,
  };
}
