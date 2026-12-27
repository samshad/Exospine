import { useFormatting } from '@/components/domain';
import { useBooks } from '@/db';
import {
  type BookScope,
  encodeSummaryCsv,
  isSummaryEmpty,
  type Period,
  type SummaryBlock,
  summaryFileName,
} from '@/domain';
import { downloadCsvOrSay } from '@/shared/lib/download-csv-from';
import { toast } from 'sonner';

import { NOTHING_TO_DOWNLOAD_TEXT } from '../model/report-texts';

/**
 * Summary's "Download CSV": the file of the blocks on screen (one row per currency), named for the
 * period and Book, `_filtered` while a chip narrows it. An empty period makes no file and says so.
 */
export function useSummaryCsv(
  blocks: readonly SummaryBlock[],
  period: Period,
  scope: BookScope,
  filtered: boolean,
): () => void {
  const books = useBooks();
  const { findCurrency } = useFormatting();
  return () => {
    // Tax payments are not in the file, so a block that holds only those gets no row.
    const rows = blocks.filter((block) => block.taxAlone !== true);
    if (isSummaryEmpty(rows)) {
      toast(NOTHING_TO_DOWNLOAD_TEXT);
      return;
    }
    downloadCsvOrSay(
      summaryFileName(period, scope, books.data ?? [], filtered),
      encodeSummaryCsv(rows, period, findCurrency),
    );
  };
}
