import { toast } from 'sonner';

import { DOWNLOAD_FAILED_TEXT } from './common-texts';
import { downloadCsvFile } from './download-csv';

/** Downloads a CSV already made from what is on screen; a blocked download says so. */
export function downloadCsvOrSay(fileName: string, csv: string): void {
  try {
    downloadCsvFile(fileName, csv);
  } catch {
    toast.error(DOWNLOAD_FAILED_TEXT);
  }
}

/**
 * Reads a CSV and downloads it. A failed read or a blocked download says so. With `emptyText`, a
 * result with no rows makes no file and says that instead.
 */
export async function downloadCsvFrom(
  read: () => Promise<{ readonly csv: string; readonly count: number }>,
  fileName: string,
  emptyText?: string,
): Promise<void> {
  try {
    const { csv, count } = await read();
    if (count === 0 && emptyText !== undefined) toast(emptyText);
    else downloadCsvOrSay(fileName, csv);
  } catch {
    toast.error(DOWNLOAD_FAILED_TEXT);
  }
}
