import {
  customReportStateJson,
  type CustomReportState,
  parseCustomReportStateText,
  parseSavedReportId,
  type SavedReport,
  SAVED_REPORTS_MAX,
  type SavedReportId,
  type UtcMillis,
  utcMillis,
} from '@/domain';

import type { ReadClient, SqlValue, Statement } from '../client/db-client';
import { reorderStatements } from './reorder-statements';
import { SET_STAMP, updateRowStatement } from './sql-fragment';
import { SAVED_REPORT_COLUMNS } from './table-columns';

interface SavedReportRow extends Record<string, SqlValue> {
  id: string;
  name: string;
  filter: string;
  sort_order: number;
  created_at: number;
  updated_at: number;
}

const SELECT = `SELECT ${SAVED_REPORT_COLUMNS.join(', ')} FROM saved_reports`;

/** A stored row as a Saved Report; null when its id or its report does not read. */
function rowToSavedReport(row: SavedReportRow): SavedReport | null {
  const id = parseSavedReportId(row.id);
  const state = parseCustomReportStateText(row.filter);
  if (!id.ok || state === null) return null;
  return {
    id: id.value,
    name: row.name,
    state,
    sortOrder: row.sort_order,
    createdAt: utcMillis(row.created_at),
    updatedAt: utcMillis(row.updated_at),
  };
}

/** Every Saved Report in list order. */
export async function listSavedReports(client: ReadClient): Promise<SavedReport[]> {
  const rows = await client.query<SavedReportRow>(`${SELECT} ORDER BY sort_order, name`);
  return rows.flatMap((row) => rowToSavedReport(row) ?? []);
}

/** One Saved Report, or null when it is gone or unreadable. */
export async function getSavedReport(
  client: ReadClient,
  id: SavedReportId,
): Promise<SavedReport | null> {
  const rows = await client.query<SavedReportRow>(`${SELECT} WHERE id = ?`, [id]);
  const row = rows[0];
  return row === undefined ? null : rowToSavedReport(row);
}

/** Holds a write back while the list is full, even when another tab filled it after the read. */
const ROOM_LEFT = `(SELECT COUNT(*) FROM saved_reports) < ${String(SAVED_REPORTS_MAX)}`;

/**
 * Adds a report at the top: the rest shift down one place, the new one sits at 0. Both writes
 * wait for room, so a full list writes nothing, and for an id never stored nor deleted, so a late
 * repeat writes nothing. `now` is its created and updated time.
 */
export function createSavedReportStatements(report: SavedReport, now: UtcMillis): Statement[] {
  const mayAdd = `${ROOM_LEFT} AND NOT EXISTS (SELECT 1 FROM saved_reports WHERE id = ?)
    AND NOT EXISTS (
      SELECT 1 FROM delete_markers WHERE table_name = 'saved_reports' AND row_id = ?
    )`;
  return [
    {
      sql: `UPDATE saved_reports SET sort_order = sort_order + 1, ${SET_STAMP} WHERE ${mayAdd}`,
      params: [now, report.id, report.id],
    },
    {
      sql: `INSERT INTO saved_reports (${SAVED_REPORT_COLUMNS.join(', ')})
        SELECT ?, ?, ?, 0, ?, ? WHERE ${mayAdd}`,
      params: [
        report.id,
        report.name,
        customReportStateJson(report.state),
        now,
        now,
        report.id,
        report.id,
      ],
    },
  ];
}

/** Save Changes: the state as it is, tax settings kept as stored. Never changes name or place. */
export const updateSavedReportStateStatement = (
  id: SavedReportId,
  state: CustomReportState,
  now: UtcMillis,
): Statement =>
  updateRowStatement('saved_reports', ['filter'], [customReportStateJson(state)], id, now);

export const renameSavedReportStatement = (
  id: SavedReportId,
  name: string,
  now: UtcMillis,
): Statement => updateRowStatement('saved_reports', ['name'], [name], id, now);

/** One update per report whose place changed; the new order is 0 to n-1. */
export const reorderSavedReportsStatements = (
  current: readonly SavedReport[],
  orderedIds: readonly SavedReportId[],
  now: UtcMillis,
): Statement[] => reorderStatements('saved_reports', current, orderedIds, now);
