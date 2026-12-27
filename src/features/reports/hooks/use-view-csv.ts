import { downloadCsvOrSay } from '@/shared/lib/download-csv-from';
import type { LoadStatus } from '@/shared/lib/load-status';
import { toast } from 'sonner';

import type { LedgerCsv } from '../model/ledger-owner';
import { NOTHING_TO_DOWNLOAD_TEXT } from '../model/report-texts';

/**
 * The "CSV" of a view that is a table of rows (Breakdown, Compare, Trend, and the Tax Report's
 * "Figures"): the file of the rows on screen, named `fileName`. While the view is not `ready` (still
 * loading, or failed) there is no file and no message, and the action is busy; a loaded view with no
 * rows (`null`) makes no file and says so.
 */
export function useViewCsv(rows: string | null, fileName: string, status: LoadStatus): LedgerCsv {
  const ready = status === 'ready';
  return {
    busy: !ready,
    download: () => {
      if (!ready) return;
      if (rows === null) {
        toast(NOTHING_TO_DOWNLOAD_TEXT);
        return;
      }
      downloadCsvOrSay(fileName, rows);
    },
  };
}
