import { formatCivilDate, formatTimeOfDayToMinute, msUntilMidnight, todayIn } from '@/domain';
import type { UtcMillis } from '@/domain';
import type { SyncNotice, SyncStatus } from '@/domain/sync/status';

export const damagedText = (device: string): string =>
  `Couldn't read the data of ${device}. Open Exospine there to mend it.`;

export const MISSING_DATA_TEXT = "Couldn't find your data in Google Drive. Trying again soon.";

const TROUBLE_TEXT: Record<NonNullable<SyncStatus['trouble']>, string> = {
  busy: 'Google Drive is busy. Trying again soon.',
  full: 'Google Drive is full. Free some space, and the upload goes on by itself.',
  failed: "Couldn't reach Google Drive. Trying again soon.",
  missing: MISSING_DATA_TEXT,
};

/** Notices that only tell what happened; every other one is a question or a stop. */
const TOLD: readonly SyncNotice['kind'][] = ['restored', 'safety-saved'];

/** The wall clock of `timeZone` at `at`, written as the app writes a date and a time. */
function dateAndTime(at: UtcMillis, timeZone: string): string {
  const seconds = Math.floor((86_400_000 - msUntilMidnight(at, timeZone)) / 1000);
  return `${formatCivilDate(todayIn(at, timeZone))} ${formatTimeOfDayToMinute(seconds)}`;
}

/** A Restore or Erase All Data that has not ended. */
function jobText({ job, tie }: SyncStatus, signedOut: boolean): string {
  const account = tie?.email ?? 'that account';
  if (job === 'restore') {
    const next = signedOut ? `Sign in with ${account} to finish it.` : 'It goes on by itself.';
    return `The restore is not finished. ${next}`;
  }
  if (!signedOut) return 'Erase All Data is not finished. It goes on by itself.';
  return `Erase All Data is not finished. Signing in with ${account} finishes it and clears this device.`;
}

/** What the line needs beside the status. */
export interface StatusLineContext {
  /** The account this Device syncs with is not the one signed in. */
  readonly signedOut: boolean;
  /** The status took too long to read. */
  readonly unread: boolean;
  readonly timeZone: string;
}

/** The one line that says where the data stands; empty while the status is read, null for none. */
export function syncStatusLine(
  status: SyncStatus,
  { signedOut, unread, timeZone }: StatusLineContext,
): string | null {
  const { ready, job, activity, trouble, waiting, lastUploadAt, notices } = status;
  if (!ready) return unread ? "Couldn't read the Sync status. Reload to try again." : '';
  if (job !== null) return jobText(status, signedOut);
  if (activity === 'off') return null;
  if (trouble !== null) return TROUBLE_TEXT[trouble];
  if (activity === 'uploading') return 'Uploading…';
  const changes = waiting === 1 ? '1 change' : `${String(waiting)} changes`;
  if (activity === 'offline') {
    return waiting === 0 ? 'Offline' : `Offline, ${changes} waiting to upload`;
  }
  // With nothing counted, something may still be to send, or to take over once it can go on.
  if (activity === 'waiting') {
    return waiting === 0 ? 'Waiting to sync' : `${changes} waiting to upload`;
  }
  if (notices.some(({ kind }) => !TOLD.includes(kind))) return null;
  if (lastUploadAt === null) return 'Up to date.';
  return `Up to date. Last upload ${dateAndTime(lastUploadAt, timeZone)}.`;
}
