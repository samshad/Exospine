/**
 * The one write that replaces this Device's synced data with what Drive holds: for an untouched
 * Device that joins, for a take-over and for Replace. No brake here: the person chose it, or a
 * Restore on another Device did.
 */
import { type AccountId, resolveRestoredPrimaryAccountId } from '@/domain';
import type { BackupData } from '@/domain/snapshot/backup-row-schemas';
import { SYNCED_BACKUP_TABLES } from '@/domain/snapshot/backup-schema';
import { type CurrencyClash, mergeDevices, type NamedFile } from '@/domain/sync/currency-merge';
import type { EpochPlace } from '@/domain/sync/epoch';
import type { SyncNotice } from '@/domain/sync/status';

import type { Statement } from '../client/db-client';
import { getDevicePreference } from '../repositories/device-preferences-repository';
import {
  failIfChangedSince,
  FORGET_DRIVE_NOTES,
  isChangedSinceError,
  type MergeBase,
  PAUSE_RECORDING,
  RESUME_RECORDING,
  setSyncStateStatement,
} from '../repositories/sync-state-repository';
import { saveKeys } from '../save/save-keys';
import { saveThroughTracker } from '../save/save-write';
import { replacingData } from '../snapshot/data-watch';
import { buildRestoreStatements } from '../snapshot/restore-statements';
import { keepLastReportMarks } from '../snapshot/restore-write';
import { placeStatements } from './first-upload';
import type { SyncRun } from './sync-run';

const nothing = (): BackupData =>
  Object.fromEntries(SYNCED_BACKUP_TABLES.map((table) => [table, []])) as unknown as BackupData;

/** The merge of the files alone: nothing of this Device's data is in it. */
export function planReplacement(files: readonly NamedFile[]): BackupData | CurrencyClash {
  const plan = mergeDevices(nothing(), files, new Set(), '');
  return 'kind' in plan ? plan : plan.data;
}

export const noticeStatement = (
  notice: Extract<SyncNotice, { kind: 'restored' | 'safety-saved' }>,
): Statement => setSyncStateStatement('notice', JSON.stringify(notice));

export interface Replacement {
  readonly data: BackupData;
  /** The files `data` was made from, so that they are not read again. */
  readonly seen: readonly { readonly id: string; readonly revision: string }[];
  readonly marker: EpochPlace;
  /** Read before the data that is replaced was copied or looked at. */
  readonly base: MergeBase;
  /** Written in the same transaction, after all else: tie, Device id and name, notice. */
  readonly also?: readonly Statement[];
}

/** `stale`: a save or a Clear came after `base`. `failed`: not written, or not known to be. */
export type ReplaceOutcome = 'written' | 'stale' | 'failed';

/** To be run while saves are held back. The caller refreshes the queries after `written`. */
export async function replaceData(
  run: SyncRun,
  { data, seen, marker, base, also = [] }: Replacement,
): Promise<ReplaceOutcome> {
  const stored = await getDevicePreference(run.client, 'primaryAccountId');
  const current = stored === null ? null : (stored as AccountId);
  const next = resolveRestoredPrimaryAccountId(data.accounts, current);
  const statements = [
    failIfChangedSince(base),
    PAUSE_RECORDING,
    ...buildRestoreStatements({ data }, current, next),
    ...(await keepLastReportMarks(run.client)),
    RESUME_RECORDING,
    ...FORGET_DRIVE_NOTES,
    ...seen.map((file) => setSyncStateStatement(`seen:${file.id}`, file.revision)),
    ...placeStatements(marker),
    ...also,
  ];
  // Looked at last: a sign-out, another account or a lost tab since the files were read.
  if (run.stopped()) return 'failed';
  try {
    await replacingData(run.tracker, () =>
      saveThroughTracker(run.tracker, saveKeys.syncMerge, statements),
    );
    return 'written';
  } catch (error) {
    return isChangedSinceError(error) ? 'stale' : 'failed';
  }
}
