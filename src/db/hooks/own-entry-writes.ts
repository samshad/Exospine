import type { EntryId, UtcMillis } from '@/domain';
import { ATTACHMENT_LIMITS } from '@/domain/attachments/attachment';

import type { ReadClient } from '../client/db-client';
import { onBackupRestored } from './backup-restored';

/** One planned edit of a stored Entry: the stamp it rests on, and the one it gives. */
interface OwnWrite {
  /** Which press it belongs to: a later press has a higher number. */
  readonly press: number;
  readonly base: number;
  readonly stamp: number;
}

// 32 edits, and one late link for each Attachment of an Entry: a chain cut short loses own stamps.
const MAX_WRITES = 32 + ATTACHMENT_LIMITS.perEntryMax;
const MAX_ENTRIES = 500;

/**
 * Per open database and Entry: the edits this page planned, written or not. The newest
 * `MAX_WRITES` of the `MAX_ENTRIES` Entries written last; a Restore forgets them.
 */
const writes = new WeakMap<ReadClient, Map<EntryId, OwnWrite[]>>();
onBackupRestored((client) => writes.delete(client));

let presses = 0;
/** The number of a new press of Save. */
export const nextPress = (): number => (presses += 1);

/** Notes an edit when it is planned, so that another one of this page knows its stamp. */
export function noteOwnWrite(client: ReadClient, id: EntryId, write: OwnWrite): void {
  const entries = writes.get(client) ?? new Map<EntryId, OwnWrite[]>();
  writes.set(client, entries);
  const own = [...(entries.get(id) ?? []), write].slice(-MAX_WRITES);
  // A Map keeps the order of insertion: putting the Entry in again moves it to the end.
  entries.delete(id);
  entries.set(id, own);
  const [oldest] = entries.keys();
  if (entries.size > MAX_ENTRIES && oldest !== undefined) entries.delete(oldest);
}

/**
 * The press that brought the Entry from the stamp `from` to the stamp `to`, when only other
 * presses of this page than `press` lie between; null when somebody else wrote it, or nobody did.
 */
export function ownPressBetween(
  client: ReadClient,
  id: EntryId,
  { from, to, press }: { from: UtcMillis; to: UtcMillis; press: number },
): number | null {
  const own = writes.get(client)?.get(id) ?? [];
  // A stamp is always above the one it rests on, so this ends.
  const reaches = (stamp: number): boolean =>
    stamp === from || own.some((one) => one.stamp === stamp && reaches(one.base));
  const last = own.findLast((one) => one.stamp === to && one.press !== press && reaches(one.base));
  return last?.press ?? null;
}
