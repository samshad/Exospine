/** What a person may do with the Attachments of an Entry right now. */
import { orderNotices } from '../sync/notices';
import type { SyncNotice } from '../sync/status';

/** The kinds of `SessionState` in `src/db/session/`. */
export type AttachmentSession = 'checking' | 'signed-in' | 'offline' | 'expired' | 'local-only';

/** The notices that stop Drive for this Device. */
type BlockingNotice = Extract<
  SyncNotice['kind'],
  'wrong-account' | 'erased' | 'removed' | 'join-choice'
>;

export type AccessReason = 'offline' | 'sign-in' | BlockingNotice;

/** `shut` with no reason: still being read. */
export type Access =
  | { readonly kind: 'yes' }
  | { readonly kind: 'hidden' }
  | { readonly kind: 'shut'; readonly reason: AccessReason | null };

export interface AttachmentAccess {
  readonly add: Access;
  /** Open and Preview. */
  readonly read: Access;
  readonly remove: Access;
}

const YES: Access = { kind: 'yes' };
const HIDDEN: Access = { kind: 'hidden' };

interface DriveState {
  readonly session: AttachmentSession;
  readonly tied: boolean;
  readonly online: boolean;
  readonly notices: readonly SyncNotice[];
}

function isBlocking(kind: SyncNotice['kind']): kind is BlockingNotice {
  return (
    kind === 'wrong-account' || kind === 'erased' || kind === 'removed' || kind === 'join-choice'
  );
}

/** What Add and Open share: the first line that fits counts. */
function driveAccess({ session, tied, online, notices }: DriveState): Access {
  if (!online || session === 'offline') return { kind: 'shut', reason: 'offline' };
  if (session === 'checking') return { kind: 'shut', reason: null };
  if (session === 'local-only' || session === 'expired') return { kind: 'shut', reason: 'sign-in' };
  const blocking = orderNotices(notices)
    .map((notice) => notice.kind)
    .find(isBlocking);
  if (blocking !== undefined) return { kind: 'shut', reason: blocking };
  return tied ? YES : { kind: 'shut', reason: null };
}

/** `locked`: a Closed Account, a locked Transfer, or a form without Save. */
export function attachmentAccess({
  offered,
  locked,
  ...state
}: DriveState & {
  readonly offered: boolean;
  readonly locked: boolean;
}): AttachmentAccess {
  const read = driveAccess(state);
  if (locked) return { add: HIDDEN, read, remove: HIDDEN };
  // Where sign-in is not offered, Settings has nothing to point to.
  const noSignIn = !offered && read.kind === 'shut' && read.reason === 'sign-in';
  return { add: noSignIn ? HIDDEN : read, read, remove: YES };
}

/** False only when there is nothing to show and no way to add. */
export function showsAttachments({
  offered,
  tied,
  stored,
}: {
  readonly offered: boolean;
  readonly tied: boolean;
  /** How many rows the Entry has. */
  readonly stored: number;
}): boolean {
  return offered || tied || stored > 0;
}
