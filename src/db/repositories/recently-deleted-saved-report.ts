import {
  customReportStateJson,
  parseCustomReportState,
  parseSavedReportId,
  type RecentlyDeletedItem,
  type SavedReport,
  utcMillis,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { isCount, isRecord, isText } from '@/shared/lib/json-guards';
import { BIN_EXISTS } from './recently-deleted-row';
import { SAVED_REPORT_COLUMNS } from './table-columns';

type SavedReportPayload = Extract<RecentlyDeletedItem['payload'], { type: 'saved-report' }>;

/** The Saved Report kept in a bin item's JSON; null when any field is wrong. */
export function savedReportOf(raw: unknown): SavedReport | null {
  if (!isRecord(raw)) return null;
  const id = isText(raw.id) ? parseSavedReportId(raw.id) : null;
  const state = parseCustomReportState(raw.state);
  if (!id?.ok || state === null || !isText(raw.name) || !isCount(raw.sortOrder)) return null;
  if (!isCount(raw.createdAt) || !isCount(raw.updatedAt)) return null;
  return {
    id: id.value,
    name: raw.name,
    state,
    sortOrder: raw.sortOrder,
    createdAt: utcMillis(raw.createdAt),
    updatedAt: utcMillis(raw.updatedAt),
  };
}

/** Removes the Saved Report row. */
export function removeSavedReportRowsStatements(payload: SavedReportPayload): Statement[] {
  return [{ sql: 'DELETE FROM saved_reports WHERE id = ?', params: [payload.report.id] }];
}

/** Puts a Saved Report back at its stored `sort_order`, guarded like the Tax Rate row. */
export function reinsertSavedReportRowsStatements(
  payload: SavedReportPayload,
  itemId: string,
  updatedAt: number,
): Statement[] {
  const { report } = payload;
  return [
    {
      sql: `INSERT INTO saved_reports (${SAVED_REPORT_COLUMNS.join(', ')})
        SELECT ?, ?, ?, ?, ?, ?
        WHERE ${BIN_EXISTS} AND NOT EXISTS (SELECT 1 FROM saved_reports WHERE id = ?)`,
      params: [
        report.id,
        report.name,
        customReportStateJson(report.state),
        report.sortOrder,
        report.createdAt,
        updatedAt,
        itemId,
        report.id,
      ],
    },
  ];
}
