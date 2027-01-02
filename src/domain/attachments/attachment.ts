/** A file of an Entry: the row that names it in the person's Google Drive. */
import type { UtcMillis } from '../dates/instant';
import type { EntryId } from '../entries/entry';

export interface Attachment {
  readonly id: string;
  readonly entryId: EntryId;
  readonly driveFileId: string;
  readonly fileName: string;
  readonly mediaType: string;
  readonly size: number;
  readonly createdAt: UtcMillis;
  readonly updatedAt: UtcMillis;
}

export const ATTACHMENT_LIMITS = {
  /** The largest file that can be picked. */
  uploadBytesMax: 25 * 1024 * 1024,
  /** The largest size a stored row may name. */
  storedBytesMax: 10 * 1024 * 1024 * 1024,
  perEntryMax: 50,
  fileNameMax: 255,
  mediaTypeMax: 127,
} as const;

const DRIVE_FILE_ID = /^[A-Za-z0-9_-]{10,128}$/;

export function isDriveFileId(text: string): boolean {
  return DRIVE_FILE_ID.test(text);
}

/** Oldest first; the id settles a tie. */
export function compareAttachments(
  a: Pick<Attachment, 'createdAt' | 'id'>,
  b: Pick<Attachment, 'createdAt' | 'id'>,
): number {
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}
