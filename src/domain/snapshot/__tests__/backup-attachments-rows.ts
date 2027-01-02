/** Made-up Attachment rows of a Backup, and one wrong value per column. */
import type { BackupData } from '../backup-schema';

export type AttachmentRow = BackupData['entry_attachments'][number];

export const attachmentRow = (over: Partial<AttachmentRow> = {}): AttachmentRow => ({
  id: 'at-file',
  entry_id: 'e1',
  drive_file_id: 'drive-file-0001',
  file_name: 'receipt.jpg',
  media_type: 'image/jpeg',
  size: 2048,
  created_at: 1000,
  updated_at: 2000,
  ...over,
});

const TEXT_FAULTS = [
  ['missing', undefined],
  ['null', null],
  ['a number', 5],
] as const;

const NUMBER_FAULTS = [
  ['missing', undefined],
  ['null', null],
  ['a text', '1000'],
  ['not whole', 1000.5],
] as const;

type Fault = readonly [column: keyof AttachmentRow, what: string, value: unknown];

const faults = (
  column: keyof AttachmentRow,
  list: readonly (readonly [string, unknown])[],
): Fault[] => list.map(([what, value]) => [column, what, value]);

export const BAD_ATTACHMENT_FIELDS: readonly Fault[] = [
  ...faults('id', TEXT_FAULTS),
  ...faults('entry_id', TEXT_FAULTS),
  ...faults('drive_file_id', TEXT_FAULTS),
  ...faults('file_name', [...TEXT_FAULTS, ['empty', '']]),
  ...faults('media_type', TEXT_FAULTS),
  ...faults('size', NUMBER_FAULTS),
  ...faults('created_at', NUMBER_FAULTS),
  ...faults('updated_at', NUMBER_FAULTS),
];

/** The good row with that one field wrong; `undefined` takes the field away. */
export function brokenRow(column: keyof AttachmentRow, value: unknown): AttachmentRow {
  const row: Record<string, unknown> = { ...attachmentRow(), [column]: value };
  if (value === undefined) Reflect.deleteProperty(row, column);
  return row as unknown as AttachmentRow;
}
