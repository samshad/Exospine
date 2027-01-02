/** The row an upload gets, for the link made with the save and the one made after it. */
import { type Attachment, isDriveFileId } from '@/domain/attachments/attachment';
import type { Upload } from '@/domain/attachments/upload';
import type { UtcMillis } from '@/domain/dates/instant';
import type { EntryId } from '@/domain/entries/entry';

export type Sendable = Upload & { readonly driveFileId: string };

export const isSendable = (upload: Upload): upload is Sendable =>
  upload.state.kind === 'done' && upload.driveFileId !== null && isDriveFileId(upload.driveFileId);

export const attachmentOf = (
  { id, driveFileId, name, mediaType, size, createdAt }: Sendable,
  entryId: EntryId,
  now: UtcMillis,
): Attachment => ({
  id,
  entryId,
  driveFileId,
  fileName: name,
  mediaType,
  size,
  createdAt,
  updatedAt: now,
});
