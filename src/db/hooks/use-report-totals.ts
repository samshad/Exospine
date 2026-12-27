import { ALL_BOOKS_SCOPE, type EntryFilter, reportTotals, type ReportTotals } from '@/domain';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { filteredTotalGroups } from '../repositories/filtered-totals';
import type { ReportNarrowing } from '../repositories/report-narrowing-sql';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';
import { sqlContext } from './use-filtered-entries';
import { typedMarksKey, useTypedMarks } from './use-typed-marks';

/**
 * The Custom Report's Income, Expense, Net and tax per currency over every match, in the report's
 * own narrowing. Never gated on `isFilterActive`: an empty filter still reads the period's Entries.
 */
export function useReportTotals(
  filter: EntryFilter,
  narrowing: ReportNarrowing,
  enabled = true,
): UseQueryResult<ReportTotals[]> {
  const { client } = useDatabase();
  const marks = useTypedMarks();
  return useQuery({
    enabled,
    queryKey: [
      ...queryKeys.reportTotals(filter, narrowing),
      ...typedMarksKey(marks, filter, narrowing),
    ],
    queryFn: async () =>
      reportTotals(
        await filteredTotalGroups(
          client,
          filter,
          // Every Book: the report's own Book picks (`narrowing.bookIds`) replace the page scope.
          await sqlContext(client, ALL_BOOKS_SCOPE, narrowing, marks),
        ),
      ),
  });
}
