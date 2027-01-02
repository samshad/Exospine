/**
 * A save that takes Attachments along, in its own transaction. A receipt never costs anyone an
 * Entry: an upload that is not ready is left out and linked later.
 */
import type { UtcMillis } from '@/domain/dates/instant';
import type { EntryId } from '@/domain/entries/entry';
import {
  isRetryingSave,
  type RetryingSaveError,
  UncheckedSaveError,
} from '@/shared/lib/retrying-save';

import type { Statement } from '../client/db-client';
import {
  attachmentsSettled,
  linkAttachmentStatement,
  unlinkAttachmentStatements,
} from '../repositories/attachments-repository';
import { getEntry } from '../repositories/entries-repository';
import type { Database } from '../startup/start-database';
import { type UploadClaim, uploadsOf } from '../sync/attachment-uploads';
import { readUntilItWorks } from './read-until-it-works';
import { attachmentOf, isSendable, type Sendable } from './upload-row';

export interface AttachmentChange {
  /** Ids of uploads. */
  readonly add: readonly string[];
  /** Ids of stored Attachments. */
  readonly remove: readonly string[];
}

interface Target {
  readonly entryId: EntryId;
  readonly isNew: boolean;
  /** The Entry to look for instead: a switched Entry stays stored, so this one tells of the write. */
  readonly writtenWith?: EntryId;
}

/** Whether this very edit of a Loan payment is stored. Rejects when the read fails. */
export type DidLand = () => Promise<boolean>;

/** What a kept save came to. `unchecked`: sent, but its check keeps failing. */
function endOfKept({ settled, unchecked }: RetryingSaveError) {
  const end = settled.then((saved) => (saved ? 'saved' : 'dropped'));
  return unchecked ? Promise.race([unchecked.then(() => 'unchecked'), end]) : end;
}

/**
 * Ends the claim of a save that threw. An upload is given back only after a read that worked,
 * because one given back may be discarded and its file moved to the trash.
 */
async function endAfter(
  error: unknown,
  database: Database,
  claim: UploadClaim,
  add: readonly string[],
  { entryId, isNew, writtenWith }: Target,
  didLand: DidLand | undefined,
): Promise<void> {
  let unchecked = error instanceof UncheckedSaveError;
  const kept = isRetryingSave(error);
  if (isRetryingSave(error)) {
    const end = await endOfKept(error);
    if (end === 'saved') {
      claim.landed();
      return;
    }
    unchecked = end === 'unchecked';
  }
  const { client } = database;
  const uploads = uploadsOf(database);
  const named = new Set(add);
  await readUntilItWorks(
    async () => {
      const linked = (await attachmentsSettled(client, add)).size > 0;
      // A new Entry that is stored was written by this save, and an unchecked edit counts the
      // same. An edited Loan payment stays stored when it is held back, so its edit is asked.
      const stored =
        !linked &&
        (isNew || unchecked) &&
        (didLand ? await didLand() : (await getEntry(client, writtenWith ?? entryId)) !== null);
      if (linked || stored) claim.landed();
      // The form of a Loan edit that was kept or not checked may be gone: the person is told.
      else claim.refused(didLand !== undefined && (kept || unchecked));
    },
    () => uploads.getUploads().some(({ id }) => named.has(id)),
  );
}

/**
 * Runs `save` with the uploads of `change.add` claimed. `save` asks `statementsAt` for what it
 * writes last, with the stamp of its Entry; which uploads go along is fixed at the first ask. Its
 * result and errors go to the caller unchanged, and nothing that follows them is waited for.
 */
export async function saveWithAttachments<T>(
  database: Database,
  change: AttachmentChange,
  on: Target,
  save: (
    statementsAt: (now: UtcMillis) => readonly Statement[],
    checkedWith: (didLand: DidLand) => void,
  ) => Promise<T>,
): Promise<T> {
  const uploads = uploadsOf(database);
  const add = [...new Set(change.add)];
  // Ahead of the first `await`: a claimed upload cannot be discarded.
  const claim = uploads.claim(add, on.entryId);
  let going: readonly Sendable[] | undefined;
  const ready = () => {
    // While all rows are being replaced nothing is linked here; it is linked later.
    if (uploads.isReplacing()) return [];
    const all = uploads.getUploads();
    return add.flatMap((id) => all.find((upload) => upload.id === id) ?? []).filter(isSendable);
  };
  const statementsAt = (now: UtcMillis) => {
    going ??= ready();
    return [
      ...change.remove.flatMap((id) => unlinkAttachmentStatements(id, now)),
      ...going.map((upload) => linkAttachmentStatement(attachmentOf(upload, on.entryId, now))),
    ];
  };
  let didLand: DidLand | undefined;
  try {
    const result = await save(statementsAt, (ask) => {
      didLand = ask;
    });
    claim.landed();
    return result;
  } catch (error) {
    void endAfter(error, database, claim, add, on, didLand).catch(() => undefined);
    throw error;
  }
}
