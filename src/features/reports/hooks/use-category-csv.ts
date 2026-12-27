import {
  type BenchmarkRow,
  type Book,
  type BookScope,
  type CategoryKind,
  type CivilDate,
  type CurrencyInfo,
  categoryReportFileName,
  encodeCategoryReportCsv,
  type LookBack,
} from '@/domain';
import { downloadCsvOrSay } from '@/shared/lib/download-csv-from';
import { toast } from 'sonner';

import { NOTHING_TO_DOWNLOAD_TEXT } from '../model/report-texts';

interface CategoryCsvInput {
  rows: readonly BenchmarkRow[];
  currency: CurrencyInfo | null;
  /** True when the currency picker shows: the file name then ends with the currency. */
  picked: boolean;
  month: CivilDate;
  kind: CategoryKind;
  lookBack: LookBack;
  scope: BookScope;
  books: readonly Book[];
  /** True while the report is still being read: the click does nothing. */
  loading: boolean;
}

/**
 * The Category report's "Download CSV": one row per main Category in Benchmarks order, in the shown
 * currency. An empty window makes no file and says so.
 */
export function useCategoryCsv(input: CategoryCsvInput): () => void {
  const { rows, currency, picked, month, kind, lookBack, scope, books, loading } = input;
  return () => {
    if (loading) return;
    if (rows.length === 0 || currency === null) {
      toast(NOTHING_TO_DOWNLOAD_TEXT);
      return;
    }
    downloadCsvOrSay(
      categoryReportFileName(kind, month, scope, books, picked ? currency.code : null),
      encodeCategoryReportCsv(rows, { month, kind, lookBack, currency }),
    );
  };
}
