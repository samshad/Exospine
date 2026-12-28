import {
  type BookScope,
  type CsvExportRow,
  encodeEntriesCsv,
  type EntryFilter,
  registryWithFallback,
} from '@/domain';
import { useCallback, useState } from 'react';

import type { ReadClient } from '../client/db-client';
import {
  listAllEntriesForExport,
  listFilteredEntriesForExport,
} from '../repositories/csv-export-repository';
import { listCustomCurrencies } from '../repositories/custom-currency-repository';
import type { ReportNarrowing } from '../repositories/report-narrowing-sql';
import { useDatabase } from './database-context';
import { sqlContext } from './use-filtered-entries';
import { useTypedMarks } from './use-typed-marks';

export interface CsvExportResult {
  readonly csv: string;
  readonly count: number;
}

export interface CsvExportHandle {
  readonly isExporting: boolean;
  readonly exportAll: () => Promise<CsvExportResult>;
  readonly exportFiltered: (
    filter: EntryFilter,
    scope: BookScope,
    narrowing?: ReportNarrowing,
    /** What one export writes its own way (`taxReportCsvRows`). */
    shape?: (rows: readonly CsvExportRow[]) => CsvExportRow[],
  ) => Promise<CsvExportResult>;
}

/** Reads the Custom Currencies with the rows: their decimals are never guessed. */
async function encodeRows(
  client: ReadClient,
  read: Promise<CsvExportRow[]>,
): Promise<CsvExportResult> {
  const [rows, custom] = await Promise.all([read, listCustomCurrencies(client)]);
  return { csv: encodeEntriesCsv(rows, registryWithFallback(custom)), count: rows.length };
}

/** Runs full or filtered CSV export queries and encodes 43-column v1 CSV. */
export function useCsvExport(): CsvExportHandle {
  const { client } = useDatabase();
  const marks = useTypedMarks();
  const [isExporting, setIsExporting] = useState(false);

  const exportAll = useCallback(async (): Promise<CsvExportResult> => {
    setIsExporting(true);
    try {
      return await encodeRows(client, listAllEntriesForExport(client));
    } finally {
      setIsExporting(false);
    }
  }, [client]);

  const exportFiltered = useCallback(
    async (
      filter: EntryFilter,
      scope: BookScope,
      narrowing?: ReportNarrowing,
      shape?: (rows: readonly CsvExportRow[]) => CsvExportRow[],
    ): Promise<CsvExportResult> => {
      setIsExporting(true);
      try {
        const context = await sqlContext(client, scope, narrowing, marks);
        return await encodeRows(
          client,
          listFilteredEntriesForExport(client, filter, context).then(shape),
        );
      } finally {
        setIsExporting(false);
      }
    },
    [client, marks],
  );

  return { isExporting, exportAll, exportFiltered };
}
