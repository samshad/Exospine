import {
  type AccountId,
  type BackupEnvelope,
  backupFilename,
  err,
  MAX_BACKUP_BYTES,
  ok,
  repairBackupLinks,
  type Result,
  todayIn,
  UNSUPPORTED_FILE_TEXT,
  utcMillis,
  validateBackupEnvelope,
  validateRestoredReferences,
} from '@/domain';
import { deviceTimeZone } from '@/shared/lib/device-clock';
import {
  OTHER_TAB_TEXT,
  RESTORE_ANSWER_LOST_TEXT,
  RESTORE_FAILED_TEXT,
  RESTORE_SAFETY_BACKUP_TEXT,
  RESTORE_UNSAVED_TEXT,
} from '@/shared/lib/restore-clear-texts';

import { AnswerLostError } from '../client/storage-error';
import { hasAnyEntries } from '../repositories/any-entries-query';
import { getDevicePreference } from '../repositories/device-preferences-repository';
import { hasAnyTaxFilings } from '../repositories/tax-filings-repository';
import { savesHang } from '../save/saves-hang';
import { MIGRATIONS } from '../schema/migrations';
import type { Database } from '../startup/start-database';
import { buildBackupSnapshot, computeBackupChecksum } from './export-snapshot';
import { writeRestore } from './restore-write';

export interface RestoreBackupInput {
  readonly rawText: string;
  readonly byteLength?: number;
  readonly safetyBackup?: boolean;
  readonly downloadSafetyBackup?: (filename: string, content: string) => void | Promise<void>;
}

export interface RestoreBackupResult {
  readonly restoredAt: number;
  readonly safetyBackupDownloaded: boolean;
  readonly primaryAccountId: AccountId | null;
  /** Broken links in the file that were repaired on the way in. */
  readonly repairedCount: number;
}

export type RestoreBackupErrorCode =
  | 'file-too-large'
  | 'unsupported-version'
  | 'invalid-envelope'
  | 'invalid-row'
  | 'checksum-mismatch'
  | 'broken-reference'
  | 'safety-backup-failed'
  | 'unsaved-changes'
  /** A save got no answer in 10 s. */
  | 'saving'
  /** Tied: Drive cannot be reached without a connection. */
  | 'offline'
  /** Tied: a Sync notice has to be answered first. */
  | 'sync-question'
  /** Tied: a Restore or Erase All Data is not done yet. */
  | 'busy'
  | 'storage';

export interface RestoreBackupError {
  readonly code: RestoreBackupErrorCode;
  readonly message: string;
}

/** Parses, validates envelope, verifies SHA-256 checksum, and checks restored references. */
export async function parseAndVerifyBackup(
  rawText: string,
  explicitByteLength?: number,
): Promise<Result<BackupEnvelope, RestoreBackupError>> {
  const byteLength = explicitByteLength ?? new TextEncoder().encode(rawText).byteLength;
  if (byteLength > MAX_BACKUP_BYTES) {
    return err({ code: 'file-too-large', message: 'file is larger than 100 MB' });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return err({ code: 'invalid-envelope', message: UNSUPPORTED_FILE_TEXT });
  }

  const envelopeResult = validateBackupEnvelope(parsed, {
    byteLength,
    knownMigrationIds: MIGRATIONS.map((migration) => migration.id),
  });
  if (!envelopeResult.ok) return err(envelopeResult.error);

  const rawData = (parsed as { data: Record<string, unknown> }).data;
  const expectedChecksum = await computeBackupChecksum(rawData);
  if (expectedChecksum !== envelopeResult.value.checksum.toLowerCase()) {
    return err({ code: 'checksum-mismatch', message: 'file integrity check failed' });
  }

  const refResult = validateRestoredReferences(envelopeResult.value.data);
  if (!refResult.ok) {
    return err({ code: 'broken-reference', message: refResult.error.message });
  }

  return ok(envelopeResult.value);
}

/** What a Restore that changed nothing says: a stopped tab says that instead. */
export function unchanged(
  tracker: Database['tracker'],
  code: RestoreBackupErrorCode,
  text: string,
): RestoreBackupError {
  return { code, message: tracker.getState().stopped ? OTHER_TAB_TEXT : text };
}

function notSaved(tracker: Database['tracker']): RestoreBackupError {
  return unchanged(tracker, 'storage', RESTORE_FAILED_TEXT);
}

function noSafetyBackup(tracker: Database['tracker']): RestoreBackupError {
  return unchanged(tracker, 'safety-backup-failed', RESTORE_SAFETY_BACKUP_TEXT);
}

/** A read before the write. One that fails has sent nothing, and its raw reason is not shown. */
async function readFirst<T>(
  tracker: Database['tracker'],
  read: () => Promise<T>,
): Promise<Result<T, RestoreBackupError>> {
  try {
    return ok(await read());
  } catch {
    return err(notSaved(tracker));
  }
}

/**
 * A Restore does not start on top of unsaved changes: each is tried once, and what stays unsaved
 * stops it, as does a follow-up step (a check, a change planned again) still open after 5 s.
 * A stopped tab says that instead, whatever still waits. A save with no answer is given up on.
 */
async function saveWaitingChanges(
  tracker: Database['tracker'],
): Promise<RestoreBackupError | null> {
  if (await savesHang(tracker)) return unchanged(tracker, 'saving', RESTORE_UNSAVED_TEXT);
  const saved = await tracker.settle(5_000);
  if (tracker.getState().stopped) return { code: 'storage', message: OTHER_TAB_TEXT };
  return saved ? null : { code: 'unsaved-changes', message: RESTORE_UNSAVED_TEXT };
}

/**
 * Validates and atomically restores an ADR 0023 v1 Backup snapshot via `SaveTracker.write`.
 * Preserves `device_preferences` (applying `primaryAccountId` fallback), except the watch on counted
 * balances (#702), and runs Safety Backup first when requested.
 */
export async function restoreBackupSnapshot(
  database: Database,
  input: RestoreBackupInput,
): Promise<Result<RestoreBackupResult, RestoreBackupError>> {
  const verified = await parseAndVerifyBackup(input.rawText, input.byteLength);
  if (!verified.ok) return verified;

  // After the checksum, which is over the file as it is.
  const { data, repairedCount } = repairBackupLinks(verified.value.data);
  const envelope = { ...verified.value, data };
  let safetyBackupDownloaded = false;

  const unsaved = await saveWaitingChanges(database.tracker);
  if (unsaved) return err(unsaved);

  // Read from the database: `Database.preferences` is a copy from the start.
  const tie = await readFirst(database.tracker, () =>
    getDevicePreference(database.client, 'syncTie'),
  );
  if (!tie.ok) return tie;
  if (tie.value !== null) {
    const answer = await database.sync.restore(envelope, repairedCount);
    // Null: Sync is not loaded, so there is no way to Drive.
    return answer ?? err(noSafetyBackup(database.tracker));
  }

  if (input.safetyBackup === true) {
    const holdsData = await readFirst(
      database.tracker,
      async () =>
        (await hasAnyEntries(database.client)) || (await hasAnyTaxFilings(database.client)),
    );
    if (!holdsData.ok) return holdsData;
    if (holdsData.value) {
      if (!input.downloadSafetyBackup) return err(noSafetyBackup(database.tracker));
      try {
        const safetySnapshot = await buildBackupSnapshot(database.client);
        const date = todayIn(utcMillis(safetySnapshot.exportedAt), deviceTimeZone());
        const filename = backupFilename('safety-backup', date);
        await input.downloadSafetyBackup(filename, JSON.stringify(safetySnapshot));
        safetyBackupDownloaded = true;
      } catch {
        return err(noSafetyBackup(database.tracker));
      }
    }
  }

  const written = await writeRestore(database, envelope.data);
  if (written.kind === 'unread') return err(notSaved(database.tracker));
  if (written.kind === 'failed') {
    if (written.error instanceof AnswerLostError) {
      return err({ code: 'storage', message: RESTORE_ANSWER_LOST_TEXT });
    }
    return err(notSaved(database.tracker));
  }

  return ok({
    restoredAt: envelope.exportedAt,
    safetyBackupDownloaded,
    primaryAccountId: written.primaryAccountId,
    repairedCount,
  });
}
