import {
  type AccountId,
  type BackupEnvelope,
  backupFilename,
  customReportStateJson,
  err,
  hasBound,
  MAX_BACKUP_BYTES,
  ok,
  olderTypedMarksOf,
  parseCustomReportStateText,
  repairBackupLinks,
  resolveRestoredPrimaryAccountId,
  type Result,
  stampBounds,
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

import type { ReadClient, Statement } from '../client/db-client';
import { AnswerLostError } from '../client/storage-error';
import { hasAnyEntries } from '../repositories/any-entries-query';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { getFormattingSettings } from '../repositories/settings-repository';
import { hasAnyTaxFilings } from '../repositories/tax-filings-repository';
import { saveKeys } from '../save/save-keys';
import { saveThroughTracker } from '../save/save-write';
import { MIGRATIONS } from '../schema/migrations';
import type { Database } from '../startup/start-database';
import { buildBackupSnapshot, computeBackupChecksum } from './export-snapshot';
import { buildRestoreStatements } from './restore-statements';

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

/**
 * The unsaved report of this device stays through a Restore, but the file brings its own number
 * format. A bound without marks gets the marks it is read in now, so it keeps its amount.
 * A report may change between this read and the write: that one is newer, and stays.
 */
export async function keepLastReportMarks(client: ReadClient): Promise<Statement[]> {
  const text = await getDevicePreference(client, 'customReportLast');
  const last = parseCustomReportStateText(text);
  if (last === null || last.filter.typedMarks !== undefined || !hasBound(last.filter)) return [];
  const older = olderTypedMarksOf(await getFormattingSettings(client));
  const filter = stampBounds(last.filter, older);
  return [
    setDevicePreferenceStatement('customReportLast', customReportStateJson({ ...last, filter }), {
      sql: "EXISTS (SELECT 1 FROM device_preferences WHERE key = 'customReportLast' AND value = ?)",
      params: [text],
    }),
  ];
}

/** What a Restore that changed nothing says: a stopped tab says that instead. */
function unchanged(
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
 * A stopped tab says that instead, whatever still waits.
 */
async function saveWaitingChanges(
  tracker: Database['tracker'],
): Promise<RestoreBackupError | null> {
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

  const device = await readFirst(database.tracker, async () => ({
    rawPrimary: await getDevicePreference(database.client, 'primaryAccountId'),
    reportMarks: await keepLastReportMarks(database.client),
  }));
  if (!device.ok) return device;
  const { rawPrimary, reportMarks } = device.value;
  const currentPrimaryId = rawPrimary === null ? null : (rawPrimary as AccountId);
  const nextPrimaryId = resolveRestoredPrimaryAccountId(envelope.data.accounts, currentPrimaryId);

  const statements = [
    ...buildRestoreStatements(envelope, currentPrimaryId, nextPrimaryId),
    ...reportMarks,
  ];
  try {
    await saveThroughTracker(database.tracker, saveKeys.backupRestore, statements);
  } catch (error) {
    if (error instanceof AnswerLostError) {
      return err({ code: 'storage', message: RESTORE_ANSWER_LOST_TEXT });
    }
    return err(notSaved(database.tracker));
  }

  return ok({
    restoredAt: envelope.exportedAt,
    safetyBackupDownloaded,
    primaryAccountId: nextPrimaryId,
    repairedCount,
  });
}
