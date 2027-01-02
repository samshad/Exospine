/** The `attachments` cell of the v1 CSV: how it is written, read and counted. */
import {
  type Attachment,
  ATTACHMENT_LIMITS,
  compareAttachments,
  isDriveFileId,
} from '../attachments';
import type { UtcMillis } from '../dates/instant';
import type { EntryId } from '../entries/entry';
import type { ImportPlan } from './csv-import-types';

/** What the file says about one Attachment. */
export type CsvAttachment = Pick<Attachment, 'driveFileId' | 'fileName' | 'mediaType' | 'size'>;

/** An item of the file with the id its row will have. */
export type PlannedAttachment = CsvAttachment & Pick<Attachment, 'id'>;

export interface ReadAttachmentsCell {
  readonly attachments: readonly CsvAttachment[];
  readonly attachmentsLeftOut: number;
}

/** A JSON list, oldest first; empty for none. */
export function formatAttachmentsCell(attachments: readonly Attachment[]): string {
  if (attachments.length === 0) return '';
  return JSON.stringify(
    [...attachments].sort(compareAttachments).map((a) => ({
      id: a.driveFileId,
      name: a.fileName,
      type: a.mediaType,
      size: a.size,
    })),
  );
}

function readItem(value: unknown): CsvAttachment | null {
  if (typeof value !== 'object' || value === null) return null;
  const { id, name, type, size } = value as Record<string, unknown>;
  if (typeof id !== 'string' || !isDriveFileId(id)) return null;
  if (typeof name !== 'string' || name === '') return null;
  if (name.length > ATTACHMENT_LIMITS.fileNameMax) return null;
  if (typeof type !== 'string' || type.length > ATTACHMENT_LIMITS.mediaTypeMax) return null;
  if (typeof size !== 'number' || !Number.isInteger(size)) return null;
  if (size < 0 || size > ATTACHMENT_LIMITS.storedBytesMax) return null;
  return { driveFileId: id, fileName: name, mediaType: type, size };
}

function listOf(cell: string): readonly unknown[] | null {
  try {
    const value: unknown = JSON.parse(cell);
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * The good items of a cell, and how many were left out: a bad item, a Drive id said twice, and all
 * past the limit of an Entry. A cell that is not a list counts as one.
 */
export function readAttachmentsCell(cell: string): ReadAttachmentsCell {
  if (cell === '') return { attachments: [], attachmentsLeftOut: 0 };
  const list = listOf(cell);
  if (list === null) return { attachments: [], attachmentsLeftOut: 1 };
  const good = new Map<string, CsvAttachment>();
  for (const value of list) {
    const item = readItem(value);
    if (item === null || good.has(item.driveFileId)) continue;
    if (good.size < ATTACHMENT_LIMITS.perEntryMax) good.set(item.driveFileId, item);
  }
  return { attachments: [...good.values()], attachmentsLeftOut: list.length - good.size };
}

/** The rows of an imported Entry. Each is 1 ms after the one before, so the file's order stays. */
function attachmentsOfEntry(
  entryId: EntryId,
  planned: readonly PlannedAttachment[],
  now: UtcMillis,
): Attachment[] {
  return planned.map((item, index) => {
    const at = (now + index) as UtcMillis;
    return { ...item, entryId, createdAt: at, updatedAt: at };
  });
}

function leftOutNote(count: number): string {
  return count === 1
    ? '1 attachment in the file could not be read and was left out.'
    : `${String(count)} attachments in the file could not be read and were left out.`;
}

/**
 * The plan with the Attachments of the Entries it saves, and one note on those left out of their
 * rows. A row that does not come in brings neither.
 */
export function withImportedAttachments(plan: ImportPlan): ImportPlan {
  const { rows, rowEntryIds, rowAttachments, now } = plan._base;
  const saved = new Set(plan.entriesToSave.map((entry) => entry.id));
  const attachmentsToSave: Attachment[] = [];
  let leftOut = 0;
  for (const row of rows) {
    const entryId = rowEntryIds.get(row.rowNumber);
    if (entryId === undefined || !saved.has(entryId)) continue;
    leftOut += row.attachmentsLeftOut;
    const planned = rowAttachments.get(row.rowNumber) ?? [];
    attachmentsToSave.push(...attachmentsOfEntry(entryId, planned, now));
  }
  const notes = leftOut > 0 ? [...plan.notes, leftOutNote(leftOut)] : plan.notes;
  return { ...plan, attachmentsToSave, notes };
}
