import {
  buildDeleteBundle,
  type RecentlyDeletedItem,
  type SavedReport,
  type SavedReportId,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { guardedBundleStatements, unchangedSinceNow } from './guarded-delete-statements';
import { restoreStatements } from './recently-deleted-restore';
import { getSavedReport } from './saved-reports-repository';
import type { SqlFragment } from './sql-fragment';

/**
 * One batch: the report moves to Recently Deleted with its Delete Marker (stamped in SQL). It
 * writes nothing when the report is already gone (or `live` does not hold). No Entry, Account, Category or Book is touched.
 */
export function deleteSavedReportStatements(
  report: SavedReport,
  now: UtcMillis,
  groupId: string,
  live: SqlFragment = {
    sql: 'EXISTS (SELECT 1 FROM saved_reports WHERE id = ?)',
    params: [report.id],
  },
): Statement[] {
  return guardedBundleStatements(
    buildDeleteBundle([{ type: 'saved-report', report }], now, groupId),
    live,
    now,
  );
}

/** Reads the live report (its stored place goes into the bin item) and plans the delete; null when it is gone. */
export async function planDeleteSavedReport(
  client: ReadClient,
  id: SavedReportId,
  now: UtcMillis,
  groupId: string,
): Promise<Statement[] | null> {
  const unchanged = await unchangedSinceNow(client, 'saved_reports', id);
  const report = await getSavedReport(client, id);
  return report === null ? null : deleteSavedReportStatements(report, now, groupId, unchanged);
}

/** Brings the report back at its stored place (the restore check ran before: name, cap). */
export const undoDeleteSavedReportStatements = (
  item: RecentlyDeletedItem,
  now: UtcMillis,
): Statement[] => restoreStatements(item, now);
