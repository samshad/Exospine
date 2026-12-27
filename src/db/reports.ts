/**
 * The Reports sub-barrel: the db reads of the Reports screens. `src/db/index.ts` re-exports it
 * with one line. Only Report screens and the lazy Tax Chip import it, so this db code stays out
 * of the main chunk.
 */
export { taxReportNarrowing } from './hooks/tax-report-narrowing';
export {
  useAccountFirstCount,
  useAccountYearGroups,
  useBreakdownGroups,
  useCategoryReportGroups,
  useFirstPostedOn,
  useReportPostedSpan,
  useTrendGroups,
} from './hooks/use-report-history';
export {
  type SummaryTotals,
  useCurrenciesInUse,
  useFilteredCount,
  useSummaryTotals,
  useUsedInRange,
} from './hooks/use-report-reads';
export { useReportTotals } from './hooks/use-report-totals';
export { useTaxOpeningReads } from './hooks/use-tax-opening-reads';
export { savedReportKeys } from './hooks/query-keys/saved-reports';
export { useDeleteSavedReport, useUndoDeleteSavedReport } from './hooks/use-saved-report-delete';
export {
  type CreateSavedReportInput,
  type CreateSavedReportResult,
  type RenameSavedReportInput,
  type RenameSavedReportResult,
  type ReorderSavedReportsInput,
  type UpdateSavedReportInput,
  useCreateSavedReport,
  useRenameSavedReport,
  useReorderSavedReports,
  useUpdateSavedReport,
} from './hooks/use-saved-report-writes';
export { useSavedReport, useSavedReports } from './hooks/use-saved-reports';
export { type ReportNarrowing, reportNarrowing } from './repositories/report-narrowing-sql';
