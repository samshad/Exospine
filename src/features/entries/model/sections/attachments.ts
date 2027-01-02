import type { Attachment, EntryId, Upload } from '@/domain';

import type { SectionModel } from './section-model';

/** The id the Attachments slice travels under when the form switches (see `section-carry.ts`). */
export const ATTACHMENTS_SECTION_ID = 'attachments';

/** Unsaved Attachment edits: upload ids to add and stored Attachment ids to remove. */
export interface AttachmentsSlice {
  readonly add: readonly string[];
  readonly remove: readonly string[];
}

export const EMPTY_ATTACHMENTS_SLICE: AttachmentsSlice = { add: [], remove: [] };

function isStringList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isAttachmentsSlice(value: unknown): value is AttachmentsSlice {
  return (
    typeof value === 'object' &&
    value !== null &&
    'add' in value &&
    'remove' in value &&
    isStringList(value.add) &&
    isStringList(value.remove)
  );
}

/** Reads an Attachments slice from the erased map, falling back to the empty slice. */
export function attachmentsSliceOf(slice: unknown): AttachmentsSlice {
  return isAttachmentsSlice(slice) ? slice : EMPTY_ATTACHMENTS_SLICE;
}

/** Uploads already owned by these Entry ids that are not yet among the stored rows. */
export function entryUploadsFor(
  uploads: readonly Upload[],
  entryIds: readonly EntryId[],
  stored: readonly Attachment[] | undefined,
): readonly Upload[] {
  if (entryIds.length === 0) return [];
  const storedIds = new Set(stored?.map((row) => row.id));
  return uploads.filter(
    (upload) =>
      (upload.owner.kind === 'saving' || upload.owner.kind === 'entry') &&
      entryIds.includes(upload.owner.entryId) &&
      !storedIds.has(upload.id),
  );
}

/** Summary line for the Attachments count; null when zero. */
export function attachmentCountText(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? '1 attachment' : `${String(count)} attachments`;
}

const KB = 1024;
const MB = KB * 1024;
const GB = MB * 1024;

/** Human-readable file size for an Attachment row. */
export function formatAttachmentSize(bytes: number): string {
  if (bytes < KB) return `${String(bytes)} B`;
  if (bytes < MB) return `${(bytes / KB).toFixed(1)} KB`;
  if (bytes < GB) return `${(bytes / MB).toFixed(1)} MB`;
  return `${(bytes / GB).toFixed(1)} GB`;
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** Entry and Transfer Attachments, kept under More options after Note. */
export const attachmentsSection: SectionModel<AttachmentsSlice, never, never> = {
  id: ATTACHMENTS_SECTION_ID,
  forms: 'both',
  slot: 'moreOptions',
  row: 15,
  place: 1,
  fields: [],
  focusTarget: '#entry-add-attachment',
  start: () => EMPTY_ATTACHMENTS_SLICE,
  dirty: (slice, initial) =>
    !sameIds(slice.add, initial.add) || !sameIds(slice.remove, initial.remove),
  validate: () => ({}),
  patch: () => ({}),
  next: () => EMPTY_ATTACHMENTS_SLICE,
  visible: (ctx) => ctx.attachments?.shown ?? false,
  attachments: (slice) =>
    slice.add.length === 0 && slice.remove.length === 0
      ? null
      : { add: slice.add, remove: slice.remove },
  summary: (slice, ctx) => {
    const info = ctx.attachments;
    if (info?.stored === undefined) return null;
    const removed = new Set(slice.remove);
    const added = new Set(slice.add);
    const keptStored = info.stored.filter((row) => !removed.has(row.id)).length;
    const activeUploads = info.entryUploads.filter((upload) => !added.has(upload.id)).length;
    return attachmentCountText(keptStored + activeUploads + slice.add.length);
  },
};
