import { type ReportNarrowing, useCsvExport } from '@/db';
import type { BookScope, EntryFilter, taxReportCsvRows } from '@/domain';
import { downloadCsvFrom } from '@/shared/lib/download-csv-from';
import { useCallback } from 'react';

import type { LedgerCsv } from '../model/ledger-owner';
import { NOTHING_TO_DOWNLOAD_TEXT } from '../model/report-texts';

/**
 * The Entries CSV of a filter, Book scope and narrowing: the rows the screen lists, except in the Tax
 * Report, whose "Entries" file holds what counts in the return (`useTaxReportCsv`). An empty result makes no file and says so.
 */
export function useFilteredCsv(
  filter: EntryFilter,
  scope: BookScope,
  fileName: string,
  narrowing?: ReportNarrowing,
  shape?: typeof taxReportCsvRows,
): LedgerCsv {
  const csvExport = useCsvExport();
  const download = useCallback(() => {
    void downloadCsvFrom(
      () => csvExport.exportFiltered(filter, scope, narrowing, shape),
      fileName,
      NOTHING_TO_DOWNLOAD_TEXT,
    );
  }, [csvExport, filter, scope, fileName, narrowing, shape]);
  return { busy: csvExport.isExporting, download };
}

/** The ledger's "Download CSV": the rows shown in the Monthly Ledger. */
export function useLedgerCsv(
  filter: EntryFilter,
  scope: BookScope,
  fileName: string,
  narrowing: ReportNarrowing | undefined,
): LedgerCsv {
  return useFilteredCsv(filter, scope, fileName, narrowing);
}
