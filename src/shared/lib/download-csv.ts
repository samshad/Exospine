import { downloadTextFile } from './download-text-file';

/** Triggers a browser download of a UTF-8 CSV file and revokes the temporary object URL. */
export function downloadCsvFile(filename: string, csvText: string): void {
  downloadTextFile(filename, csvText, 'text/csv;charset=utf-8');
}
