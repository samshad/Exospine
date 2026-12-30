/**
 * A Restore on a tied Device (ADR 0066): a Safety Backup, then one write that replaces the data,
 * takes the new place and leaves the job that carries it to Drive.
 */
import { type AccountId, type BackupEnvelope, err, ok, type Result } from '@/domain';
import type { BackupData } from '@/domain/snapshot/backup-row-schemas';
import { type EpochMarker, markerAfterRestore, standing } from '@/domain/sync/epoch';
import { isUntouched } from '@/domain/sync/first-join';
import type { SyncActionFault } from '@/domain/sync/status';
import { newId } from '@/shared/lib/new-id';
import {
  RESTORE_ANSWER_LOST_TEXT,
  RESTORE_FAILED_TEXT,
  RESTORE_UNSAVED_TEXT,
} from '@/shared/lib/restore-clear-texts';
import {
  RESTORE_DRIVE_SAFETY_TEXT,
  RESTORE_SYNC_QUESTION_TEXT,
} from '@/shared/lib/restore-tied-texts';

import { AnswerLostError } from '../client/storage-error';
import { writeGateOf } from '../hooks/query-client';
import { readSyncDevice } from '../repositories/sync-device-repository';
import {
  failIfChangedSince,
  FORGET_DRIVE_NOTES,
  getSyncState,
  isChangedSinceError,
  PAUSE_RECORDING,
  readMergeBase,
  RESUME_RECORDING,
} from '../repositories/sync-state-repository';
import { readSyncedData } from '../snapshot/export-snapshot';
import {
  type RestoreBackupError,
  type RestoreBackupErrorCode,
  type RestoreBackupResult,
  unchanged,
} from '../snapshot/restore-snapshot';
import { writeRestore } from '../snapshot/restore-write';
import type { ActionParts } from './action-parts';
import { placeStatements } from './first-upload';
import { readListing } from './read-listing';
import { noticeStatement } from './replace';
import { jobStatement } from './restore-job';
import type { DriveError } from './drive-port';
import { saveSafetyBackup } from './safety-backup';
import type { SyncRun } from './sync-run';
import { readEpochPlace } from './upload';

export type RestoreAllResult =
  | { readonly kind: 'done'; readonly primaryAccountId: AccountId | null }
  | SyncActionFault
  /** `sync-question`: a Sync notice has to be answered first. `hanging`: a save gets no answer. */
  | { readonly kind: 'sync-question' | 'answer-lost' | 'hanging' };

type Answer = Result<RestoreBackupResult, RestoreBackupError>;

/** What the outcome means to the person who asked for the Restore. */
export function restoreAnswer(
  outcome: RestoreAllResult,
  tracker: SyncRun['tracker'],
  envelope: BackupEnvelope,
  repairedCount: number,
): Answer {
  const no = (code: RestoreBackupErrorCode, text: string) => err(unchanged(tracker, code, text));
  switch (outcome.kind) {
    case 'done': {
      const { primaryAccountId } = outcome;
      const restoredAt = envelope.exportedAt;
      return ok({ restoredAt, safetyBackupDownloaded: false, primaryAccountId, repairedCount });
    }
    case 'sync-question':
      return no('sync-question', RESTORE_SYNC_QUESTION_TEXT);
    case 'busy':
      return no('busy', RESTORE_FAILED_TEXT);
    case 'saving':
      return no('unsaved-changes', RESTORE_UNSAVED_TEXT);
    case 'hanging':
      return no('saving', RESTORE_UNSAVED_TEXT);
    case 'offline':
      return no('offline', RESTORE_DRIVE_SAFETY_TEXT);
    case 'failed':
      return no('storage', RESTORE_FAILED_TEXT);
    case 'answer-lost':
      return err({ code: 'storage', message: RESTORE_ANSWER_LOST_TEXT });
    default:
      return no('safety-backup-failed', RESTORE_DRIVE_SAFETY_TEXT);
  }
}

/** Drive gave no answer before anything changed. Being offline is told as the reason. */
const noRead = ({ fault }: DriveError) =>
  ({ kind: fault === 'offline' ? 'offline' : 'safety-failed' }) as const;

/** How often the copy is made anew when a save came between it and the write. */
const TRIES = 3;

/** One Safety Backup and one write. `stale`: a save came in between, so nothing was written. */
async function attempt(
  { run }: ActionParts,
  data: BackupData,
  marker: EpochMarker,
): Promise<RestoreAllResult | 'stale'> {
  let base = await readMergeBase(run.client);
  let safetyId: string | null = null;
  if (!isUntouched(await readSyncedData(run.client))) {
    const saved = await saveSafetyBackup(run, 'restore');
    if (!saved.ok) {
      return saved.error.fault === 'saving' ? { kind: 'saving' } : noRead(saved.error);
    }
    ({ id: safetyId, base } = saved.value);
  }
  // A tied Device records until a Clear.
  if (!base.recording) return { kind: 'failed' };
  const restoreId = newId();
  const gate = writeGateOf(run.queryClient);
  if (!gate) return { kind: 'failed' };
  // A save that waits or fails would be stored on the restored rows.
  const turn = await gate.whenQuiet(run.tracker, () =>
    writeRestore(run, data, {
      before: [failIfChangedSince(base), PAUSE_RECORDING],
      after: [
        RESUME_RECORDING,
        ...FORGET_DRIVE_NOTES,
        ...placeStatements(markerAfterRestore(marker, restoreId)),
        jobStatement({ kind: 'restore', restoreId, before: marker }),
        ...(safetyId === null ? [] : [noticeStatement({ kind: 'safety-saved', safetyId })]),
      ],
      stopped: run.stopped,
    }),
  );
  if (turn === null) return { kind: 'saving' };
  const written = turn.value;
  if (written.kind === 'unread') return { kind: 'failed' };
  const done = { kind: 'done', primaryAccountId: written.primaryAccountId } as const;
  if (written.kind === 'written') return done;
  if (isChangedSinceError(written.error)) return 'stale';
  const lost = written.error instanceof AnswerLostError;
  try {
    // A lost answer: the write went through when the new place is here.
    if ((await getSyncState(run.client, 'restoreId')) === restoreId) return done;
  } catch {
    return { kind: lost ? 'answer-lost' : 'failed' };
  }
  return { kind: 'failed' };
}

export async function restoreAll(parts: ActionParts, data: BackupData): Promise<RestoreAllResult> {
  const { run, findings, account } = parts;
  const device = await readSyncDevice(run.client);
  // No tie, signed out, or another account: there can be no Safety Backup.
  if (device.tie === null || account(device.tie) === null) return { kind: 'safety-failed' };
  if ((await getSyncState(run.client, 'job')) !== null) return { kind: 'busy' };
  const listed = await readListing(run.drive, device.deviceId);
  if (!listed.ok) return noRead(listed.error);
  const { marker, removed } = listed.value;
  // `behind` is no reason to stop: the person's Restore is the newer wish.
  if (removed || standing(await readEpochPlace(run.client), marker) === 'erased') {
    return { kind: 'sync-question' };
  }
  for (let tries = 1; tries <= TRIES; tries += 1) {
    if (run.stopped()) return { kind: 'stopped' };
    const outcome = await attempt(parts, data, marker);
    if (outcome === 'stale') continue;
    // The questions were about data that is gone.
    if (outcome.kind === 'done') {
      Object.assign(findings, { question: null, joinStop: null, damaged: [], trouble: null });
      findings.behind = false;
    }
    return outcome;
  }
  return { kind: 'saving' };
}
