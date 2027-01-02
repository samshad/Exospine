/** One try to send a picked file, and the trash for a file that no row will ever name. */
import type { Upload, UploadFault } from '@/domain/attachments/upload';

import type { Database } from '../startup/start-database';

/** What the store keeps of one upload. */
export interface UploadItem {
  /** Replaced, never changed in place. */
  upload: Upload;
  /** Let go once the file is sent. */
  blob: Blob | null;
  /** The account `upload.driveFileId` was made under. */
  account: string | null;
  /** Its place among the waiting ones. */
  line: number;
  /** The current try; null when none is. */
  attempt: AbortController | null;
  /** Ends when the last try has. */
  running: Promise<void>;
  claims: number;
  leases: number;
  lapse: ReturnType<typeof setTimeout> | undefined;
  /** When a save refused it whose form may be gone; unset once the person has had that form. */
  refusedAt: number | undefined;
}

export interface Sending {
  readonly database: Database;
  account(): string | null;
  /** False once this try is no longer the one of an upload in the store. */
  current(item: UploadItem, attempt: AbortController): boolean;
  change(item: UploadItem, patch: Partial<Upload>): void;
  fail(item: UploadItem, fault: UploadFault): void;
  /** Tells the listeners and starts what may start now. */
  commit(): void;
}

async function reach({ database }: Sending) {
  return database.attachmentDrive?.() ?? null;
}

/** `noted` is the session's account as this try began. */
export async function sendUpload(
  sending: Sending,
  item: UploadItem,
  attempt: AbortController,
  noted: string,
): Promise<void> {
  const current = () => sending.current(item, attempt);
  const end = (fault: UploadFault) => {
    sending.fail(item, fault);
    sending.commit();
  };

  let drive;
  try {
    drive = await reach(sending);
  } catch {
    if (current()) end('offline');
    return;
  }
  if (!current()) return;
  if (!drive) {
    end('failed');
    return;
  }

  let { driveFileId } = item.upload;
  if (driveFileId === null) {
    const made = await drive.newFileId();
    if (!current()) return;
    // An id made while the account changed is never used.
    if (sending.account() !== noted) {
      end('signed-out');
      return;
    }
    if (!made.ok) {
      end(made.error.fault);
      return;
    }
    driveFileId = made.value;
    item.account = noted;
    sending.change(item, { driveFileId });
    sending.commit();
    // A listener may have discarded it.
    if (!current()) return;
  }

  const { blob, upload } = item;
  if (!blob) return;
  const result = await drive.upload(
    { driveFileId, id: upload.id, name: upload.name, mediaType: upload.mediaType, blob },
    (sent) => {
      const next = Math.min(sent, upload.size);
      if (!current() || next === item.upload.sent) return;
      sending.change(item, { sent: next });
      sending.commit();
    },
    attempt.signal,
  );
  if (!current()) return;
  if (!result.ok) {
    end(result.error.fault);
    return;
  }
  item.attempt = null;
  item.blob = null;
  sending.change(item, { sent: upload.size, state: { kind: 'done' } });
  sending.commit();
}

/**
 * Best effort, once the last try has ended. `allowed` is asked again after each wait: a Clear, a
 * Restore, a stop or another account may have come. `signal` ends a request that still waits.
 */
export async function trashUpload(
  sending: Sending,
  item: UploadItem,
  allowed: () => boolean,
  signal: AbortSignal,
): Promise<void> {
  await item.running;
  const { driveFileId } = item.upload;
  if (driveFileId === null || !allowed()) return;
  try {
    const drive = await reach(sending);
    if (drive && allowed()) await drive.trash(driveFileId, signal);
  } catch {
    // The file stays in the folder, as when a tab closes.
  }
}
