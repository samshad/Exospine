/** Attachments for tests: one made-up receipt, its stored row, and what the database holds. */
import type { Attachment, EntryId, UtcMillis } from '@/domain';

import type { DbClient, SqlValue, Statement } from '../../client/db-client';

/** A 2 KB photo of a receipt for the Entry `e1`, added at 1000; override any field. */
export const testAttachment = (over: Partial<Attachment> = {}): Attachment => ({
  id: 'at1',
  entryId: 'e1' as EntryId,
  driveFileId: 'drive-file-0001',
  fileName: 'receipt.jpg',
  mediaType: 'image/jpeg',
  size: 2048,
  createdAt: 1000 as UtcMillis,
  updatedAt: 1000 as UtcMillis,
  ...over,
});

/** Stores the row as it is, past every rule of the app: to set a case up, never to prove a link. */
export const storedAttachment = (over: Partial<Attachment> = {}): Statement => {
  const row = testAttachment(over);
  return {
    sql: `INSERT INTO entry_attachments
      (id, entry_id, drive_file_id, file_name, media_type, size, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      row.id,
      row.entryId,
      row.driveFileId,
      row.fileName,
      row.mediaType,
      row.size,
      row.createdAt,
      row.updatedAt,
    ],
  };
};

type Row = Record<string, SqlValue>;

/** Every column of every stored Attachment, by id. */
export const attachmentRows = (client: DbClient) =>
  client.query<Row>('SELECT * FROM entry_attachments ORDER BY id');

/** Every column of every stored Entry, by id: to show that the money stayed as it was. */
export const entryRows = (client: DbClient) =>
  client.query<Row>('SELECT * FROM entries ORDER BY id');

/** The Delete Markers of Attachments, by the id of the row they removed. */
export const attachmentMarkers = (client: DbClient) =>
  client.query<Row>(
    `SELECT row_id, deleted_at FROM delete_markers
      WHERE table_name = 'entry_attachments' ORDER BY row_id, id`,
  );
