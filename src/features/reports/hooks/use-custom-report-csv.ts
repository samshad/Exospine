import type { ReportNarrowing } from '@/db';
import {
  ALL_BOOKS_SCOPE,
  type Book,
  customReportFileName,
  type CompareFileSides,
  type EntryFilter,
  type Period,
  type ReportFilter,
} from '@/domain';
import type { LoadStatus } from '@/shared/lib/load-status';

import type { LedgerCsv } from '../model/ledger-owner';
import type { ShownView } from '../model/report-view-options';
import { useFilteredCsv } from './use-ledger-csv';
import { useViewCsv } from './use-view-csv';

/**
 * The Custom Report's "CSV": the shown view's file. The List writes the Entries in the Entries
 * columns, read with the List's own filter and narrowing over every Book, so the rows equal the List;
 * Breakdown and Compare write their rows (`csvRows`). The file name comes from the period, Books and
 * the shown view (Compare's `A-vs-B` sides), and holds a Saved Report's name.
 */
export function useCustomReportCsv(
  filter: ReportFilter,
  entryFilter: EntryFilter,
  resolved: Period,
  books: readonly Book[],
  narrowing: ReportNarrowing,
  name: string | null,
  view: ShownView,
  csvRows: string | null,
  compare: CompareFileSides | null,
  status: LoadStatus,
): LedgerCsv {
  const fileName = customReportFileName({
    name,
    period: filter.period,
    resolved,
    books: filter.books,
    bookList: books,
    view,
    ...(compare === null ? {} : { compare }),
  });
  const list = useFilteredCsv(entryFilter, ALL_BOOKS_SCOPE, fileName, narrowing);
  const rows = useViewCsv(csvRows, fileName, status);
  return view === 'list' ? list : rows;
}
