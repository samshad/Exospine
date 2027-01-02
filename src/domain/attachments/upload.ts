/** A picked file on its way to Drive. Here because a View may not import `src/db/`. */
import type { UtcMillis } from '../dates/instant';
import type { EntryId } from '../entries/entry';

export type UploadFault = 'offline' | 'signed-out' | 'busy' | 'full' | 'gone' | 'failed';

export type UploadState =
  | { readonly kind: 'waiting' | 'sending' | 'done' }
  | { readonly kind: 'failed'; readonly fault: UploadFault };

/** `editor`: picked, not saved. `saving`: a save that names it is on its way. `entry`: stored. */
export type UploadOwner =
  { readonly kind: 'editor' } | { readonly kind: 'saving' | 'entry'; readonly entryId: EntryId };

export interface Upload {
  /** Also the id of the later row. */
  readonly id: string;
  /** Null until it is made. */
  readonly driveFileId: string | null;
  readonly name: string;
  readonly mediaType: string;
  readonly size: number;
  readonly sent: number;
  readonly createdAt: UtcMillis;
  readonly state: UploadState;
  readonly owner: UploadOwner;
  /** A Clear or Restore that did not go through broke it off: its file is never moved to the trash. */
  readonly cutOff?: true;
}
