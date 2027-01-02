import type {
  AccountId,
  BookScope,
  CivilDate,
  DateRange,
  EntryFilter,
  EntryId,
  TrendReadSplit,
  WaitingRanges,
} from '@/domain';

import type { ReportNarrowing } from '../../repositories/report-narrowing-sql';

export const entryKeys = {
  entries: ['entries'] as const,
  entriesFiltered: (filter: EntryFilter, scope: BookScope, narrowing?: ReportNarrowing) =>
    ['entries', 'filtered', filter, scope, ...(narrowing ? [narrowing] : [])] as const,
  entriesSelection: (keys: readonly string[]) => ['entries', 'selection', keys] as const,
  entriesTotals: (filter: EntryFilter, scope: BookScope, narrowing?: ReportNarrowing) =>
    ['entries', 'totals', filter, scope, ...(narrowing ? [narrowing] : [])] as const,
  entriesCount: (filter: EntryFilter, scope: BookScope, narrowing?: ReportNarrowing) =>
    ['entries', 'count', filter, scope, ...(narrowing ? [narrowing] : [])] as const,
  reportTotals: (filter: EntryFilter, narrowing: ReportNarrowing) =>
    ['entries', 'report-totals', filter, narrowing] as const,
  entriesCurrencies: ['entries', 'currencies'] as const,
  entriesSummary: (filter: EntryFilter, scope: BookScope, waiting: WaitingRanges) =>
    ['entries', 'summary', filter, scope, waiting] as const,
  entriesUsed: (filter: EntryFilter, scope: BookScope) =>
    ['entries', 'used', filter, scope] as const,
  transferHalves: (group: string) => ['entries', 'transfer', group] as const,
  /** Both are named: an Entry that becomes a Transfer, or stops being one, reads again. */
  entryAttachments: ({
    entryId,
    transferGroup,
  }: {
    readonly entryId: EntryId;
    readonly transferGroup: string | null;
  }) => ['entries', 'attachments', entryId, transferGroup] as const,
  entriesAny: ['entries', 'any'] as const,
  entriesMonthTotals: (range: DateRange, scope: BookScope) =>
    ['entries', 'month-totals', range, scope] as const,
  entriesDayTotals: (range: DateRange, scope: BookScope) =>
    ['entries', 'day-totals', range, scope] as const,
  entriesMonthGroups: (filter: EntryFilter, scope: BookScope) =>
    ['entries', 'month-groups', filter, scope] as const,
  entriesFirstCount: (accountId: AccountId | null, today: CivilDate) =>
    ['entries', 'first-count', accountId, today] as const,
  entriesCategoryMonths: (filter: EntryFilter, scope: BookScope) =>
    ['entries', 'category-months', filter, scope] as const,
  entriesFirstPosted: (filter: EntryFilter, scope: BookScope, narrowing?: ReportNarrowing) =>
    ['entries', 'first-posted', filter, scope, ...(narrowing ? [narrowing] : [])] as const,
  entriesFirstStandard: (filter: EntryFilter, scope: BookScope, narrowing?: ReportNarrowing) =>
    ['entries', 'first-standard', filter, scope, ...(narrowing ? [narrowing] : [])] as const,
  reportBreakdown: (filter: EntryFilter, scope: BookScope, narrowing?: ReportNarrowing) =>
    ['entries', 'report-breakdown', filter, scope, ...(narrowing ? [narrowing] : [])] as const,
  reportTrend: (
    split: TrendReadSplit,
    filter: EntryFilter,
    scope: BookScope,
    narrowing?: ReportNarrowing,
  ) =>
    ['entries', 'report-trend', split, filter, scope, ...(narrowing ? [narrowing] : [])] as const,
  entriesRecent: (from: CivilDate, scope: BookScope) => ['entries', 'recent', from, scope] as const,
  entriesCustomCurrencyUsageAll: ['entries', 'custom-currency-usage'] as const,
  entriesCustomCurrencyUsage: (code: string) => ['entries', 'custom-currency-usage', code] as const,
  entry: (id: EntryId) => ['entries', 'one', id] as const,
};
