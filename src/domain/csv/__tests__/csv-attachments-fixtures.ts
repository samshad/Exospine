import type { Attachment } from '../../attachments/attachment';
import { utcMillis } from '../../dates/instant';
import { parseEntryId } from '../../entries/entry';
import { mustOk } from './csv-reading-fixtures';

/** A valid Drive id of 11 characters that ends in the number. */
export const driveId = (n: number): string => `1AbCdEfG${String(n).padStart(3, '0')}`;

/** One good item of an attachments cell, as the file holds it. */
export const item = (n: number, changed: Record<string, unknown> = {}) => ({
  id: driveId(n),
  name: `Receipt ${String(n)}.pdf`,
  type: 'application/pdf',
  size: 1000 + n,
  ...changed,
});

export const items = (count: number) => Array.from({ length: count }, (_, i) => item(i + 1));

/** An attachments cell holding these items. */
export const cellOf = (...list: readonly unknown[]): string => JSON.stringify(list);

export const stored = (driveFileId: string, fileName: string, size: number): Attachment => ({
  id: `row-${driveFileId}`,
  entryId: mustOk(parseEntryId('e-2')),
  driveFileId,
  fileName,
  mediaType: 'application/pdf',
  size,
  createdAt: utcMillis(3000),
  updatedAt: utcMillis(3000),
});
