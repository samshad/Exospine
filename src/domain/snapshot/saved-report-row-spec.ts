import type { RowSpec } from './backup-row-fields';

/** A `saved_reports` Backup row: `filter` holds the report's saved state text (D33). */
export const SAVED_REPORT_ROW_SPEC: RowSpec = {
  id: 'nonEmptyText',
  name: 'nonEmptyText',
  filter: 'reportState',
  sort_order: 'int',
  created_at: 'int',
  updated_at: 'int',
};

export interface BackupSavedReportRow {
  readonly id: string;
  readonly name: string;
  readonly filter: string;
  readonly sort_order: number;
  readonly created_at: number;
  readonly updated_at: number;
}
