/** The link of an upload made after its Entry's save, and why one was refused. */
import { ATTACHMENT_LIMITS } from '@/domain/attachments/attachment';
import {
  ATTACHMENT_FAILED_TEXT,
  LATE_LINK_ACCOUNT_CLOSED_TEXT,
  LATE_LINK_ENTRY_DELETED_TEXT,
  UPLOAD_REFUSAL_TEXTS,
} from '@/domain/attachments/attachment-texts';
import { utcMillis } from '@/domain/dates/instant';
import type { Entry, EntryId } from '@/domain/entries/entry';
import { nextStamp } from '@/domain/recently-deleted/restore-stamp';
import { deviceNow } from '@/shared/lib/device-clock';
import { isRetryingSave } from '@/shared/lib/retrying-save';
import type { QueryClient } from '@tanstack/react-query';

import type { ReadClient } from '../client/db-client';
import { RefusedWriteError } from '../client/refused-write-error';
import { listAccounts } from '../repositories/accounts-repository';
import {
  linkAttachmentStatement,
  listAttachments,
  stampEntryStatement,
} from '../repositories/attachments-repository';
import { getEntry, getTransferHalves } from '../repositories/entries-repository';
import { saveKeys } from '../save/save-keys';
import { saveThroughTracker } from '../save/save-write';
import type { Database } from '../startup/start-database';
import { isSyncAction } from '../sync/write-gate';
import { noteOwnWrite } from './own-entry-writes';
import { attachmentOf, type Sendable } from './upload-row';

const LATE_LINK = 'late-link';

/** Whether a mutation that may write is under way, a waiting one too; a late link is not one. */
export const isOtherWriteUnderWay = (queryClient: QueryClient): boolean =>
  queryClient.isMutating({
    predicate: ({ options: { mutationKey } }) =>
      mutationKey?.[0] !== LATE_LINK && !isSyncAction(mutationKey),
  }) > 0;

/** The Entry, or both halves of its Transfer; none when it is not stored. */
async function halvesOf(client: ReadClient, entryId: EntryId): Promise<readonly Entry[]> {
  const entry = await getEntry(client, entryId);
  if (entry === null) return [];
  return entry.transferGroup === null ? [entry] : getTransferHalves(client, entry.transferGroup);
}

export interface Refusal {
  readonly stored: boolean;
  readonly text: string;
}

/** Why a link that added no row was refused. */
export async function refusalOf(client: ReadClient, entryId: EntryId): Promise<Refusal> {
  const halves = await halvesOf(client, entryId);
  const [entry] = halves;
  if (!entry) return { stored: false, text: LATE_LINK_ENTRY_DELETED_TEXT };
  const accounts = await listAccounts(client);
  const closed = accounts.some(
    ({ id, isClosed }) => isClosed && halves.some((half) => half.accountId === id),
  );
  if (closed) return { stored: true, text: LATE_LINK_ACCOUNT_CLOSED_TEXT };
  const { transferGroup } = entry;
  const rows = await listAttachments(client, { entryId, transferGroup });
  const full = rows.length >= ATTACHMENT_LIMITS.perEntryMax;
  return { stored: true, text: full ? UPLOAD_REFUSAL_TEXTS.full : ATTACHMENT_FAILED_TEXT };
}

export interface LinkSend {
  readonly database: Database;
  readonly queryClient: QueryClient;
  readonly upload: Sendable;
  readonly entryId: EntryId;
  /** Asked right before the write, with no `await` in between. */
  readonly allowed: () => boolean;
}

export interface LinkSent {
  /** The storage did not take it, so a missing row is no refusal: send it again. */
  readonly failed: boolean;
}

/**
 * Sends the link and the Entry's stamp in one transaction, as a mutation, so that the write gate
 * holds it back during a merge. Null when nothing was sent because it is no longer allowed.
 */
export async function sendLink(send: LinkSend): Promise<LinkSent | null> {
  const { database, queryClient, upload, entryId } = send;
  const { client, tracker } = database;
  const write = async () => {
    const halves = await halvesOf(client, entryId);
    if (!send.allowed()) return false;
    const now = utcMillis(deviceNow());
    for (const { id, updatedAt } of halves) {
      // Press 0: older than every press of Save, so it never counts as a later one.
      noteOwnWrite(client, id, { press: 0, base: updatedAt, stamp: nextStamp(now, updatedAt) });
    }
    await saveThroughTracker(tracker, saveKeys.attachment(upload.id), [
      linkAttachmentStatement(attachmentOf(upload, entryId, now)),
      stampEntryStatement(entryId, now),
    ]);
    return true;
  };
  const mutation = queryClient
    .getMutationCache()
    .build(queryClient, { mutationKey: [LATE_LINK, upload.id], mutationFn: write });
  try {
    const sent = await mutation.execute(undefined);
    return sent ? { failed: false } : null;
  } catch (error) {
    if (error instanceof RefusedWriteError) return { failed: false };
    // Kept by the tracker: nothing is decided before it says what became of it.
    if (isRetryingSave(error)) return { failed: !(await error.settled) };
    return { failed: true };
  }
}
