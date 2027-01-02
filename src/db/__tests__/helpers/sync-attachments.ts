/** The late link and the removal of an Attachment, saved on a `Device` as the app does. */
import { type Attachment, type UtcMillis } from '@/domain';

import {
  linkAttachmentStatement,
  stampEntryStatement,
  unlinkAttachmentStatements,
} from '../../repositories/attachments-repository';
import type { DbClient } from '../../client/db-client';
import { attachmentRows, entryRows, testAttachment } from './attachments';
import type { Device } from './sync-devices';

/** A `Device` types its client as read-only; these two only read. */
export const attachmentsOn = (device: Device) => attachmentRows(device.database.client as DbClient);
export const entriesOn = (device: Device) => entryRows(device.database.client as DbClient);

/** Link and stamp of each receipt, in this order, stamped with the receipt's own time. */
export const linkStatements = (receipts: readonly Attachment[]) =>
  receipts.flatMap((receipt) => [
    linkAttachmentStatement(receipt),
    stampEntryStatement(receipt.entryId, receipt.createdAt),
  ]);

/** A receipt added at `at`; override any other field. */
export const receiptOf = (id: string, at: number, over: Partial<Attachment> = {}) =>
  testAttachment({
    id,
    driveFileId: `drive-file-${id}`,
    createdAt: at as UtcMillis,
    updatedAt: at as UtcMillis,
    ...over,
  });

export const link = (device: Device, ...receipts: Attachment[]) =>
  device.save(`attachment:${receipts[0]?.id ?? ''}`, linkStatements(receipts));

export const unlink = (device: Device, ids: readonly string[], at: number) =>
  device.save(
    'attachment:unlink',
    ids.flatMap((id) => unlinkAttachmentStatements(id, at as UtcMillis)),
  );
