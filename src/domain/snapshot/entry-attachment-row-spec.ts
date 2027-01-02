import type { RowSpec } from './backup-row-fields';

/** An `entry_attachments` Backup row: one file in Drive that an Entry names, by its id. */
export interface BackupEntryAttachmentRow {
  readonly id: string;
  readonly entry_id: string;
  readonly drive_file_id: string;
  readonly file_name: string;
  readonly media_type: string;
  readonly size: number;
  readonly created_at: number;
  readonly updated_at: number;
}

export const ENTRY_ATTACHMENT_ROW_SPEC: RowSpec = {
  id: 'nonEmptyText',
  entry_id: 'nonEmptyText',
  drive_file_id: 'nonEmptyText',
  file_name: 'nonEmptyText',
  media_type: 'text',
  size: 'int',
  created_at: 'int',
  updated_at: 'int',
};
