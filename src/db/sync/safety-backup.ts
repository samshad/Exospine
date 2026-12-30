/**
 * The copy of this Device's data put in Drive before anything replaces it. It is a Backup file, so
 * that Restore reads it.
 */
import { todayIn, utcMillis } from '@/domain/dates/instant';
import { err, ok, type Result } from '@/domain/result';
import { firstDeviceName } from '@/domain/sync/device-name';
import { cutPropertyValue, safetyBackupFileName, schemaVersionOf } from '@/domain/sync/drive-files';
import { deviceNow, deviceTimeZone } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';

import { writeGateOf } from '../hooks/query-client';
import { readSyncDevice } from '../repositories/sync-device-repository';
import { type MergeBase, readMergeBase } from '../repositories/sync-state-repository';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import type { DriveError } from './drive-port';
import type { SyncRun } from './sync-run';

export type SafetyReason = 'replace' | 'take-over' | 'restore' | 'brake' | 'clear';

/** The last good copy of this start. */
export interface KeptSafetyHolder {
  value: {
    readonly id: string;
    readonly reason: SafetyReason;
    /** Of the data, not `seq`, which starts at 0 again after a Clear. */
    readonly checksum: string;
  } | null;
}

export interface SafetyBackup {
  readonly id: string;
  /** Read before the data of the copy: a write planned on it fails after any later save. */
  readonly base: MergeBase;
}

async function copyData(
  run: SyncRun,
  reason: SafetyReason,
): Promise<Result<SafetyBackup, DriveError>> {
  const base = await readMergeBase(run.client);
  const snapshot = await buildBackupSnapshot(run.client);
  const { checksum } = snapshot;

  // A write that failed is tried again, and must not leave a copy each time.
  const kept = run.keptSafety.value;
  if (kept?.reason === reason && kept.checksum === checksum) {
    const listed = await run.drive.list();
    if (!listed.ok) return listed;
    // An Erase All Data since then has taken it.
    if (listed.value.some((file) => file.id === kept.id)) return ok({ id: kept.id, base });
  }

  const { name } = await readSyncDevice(run.client);
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const text = JSON.stringify(snapshot);
  const created = await run.drive.create(
    safetyBackupFileName(utcMillis(deviceNow()), newId()),
    {
      formatVersion: String(snapshot.formatVersion),
      schemaVersion: String(schemaVersionOf(snapshot.migrations)),
      deviceName: cutPropertyValue('deviceName', name ?? firstDeviceName(userAgent)),
      localDate: todayIn(utcMillis(snapshot.exportedAt), deviceTimeZone()),
      reason,
    },
    text,
  );
  if (!created.ok) return created;
  const { id, size } = created.value;
  if (size !== new TextEncoder().encode(text).byteLength) {
    // Best effort: a copy cut short must not be offered as one.
    await run.drive.remove(id);
    return err({ fault: 'failed' });
  }
  run.keptSafety.value = { id, reason, checksum };
  return ok({ id, base });
}

/** `saving`: the saves gave no quiet moment, so nothing was read and Drive was not asked. */
export type CopyError = DriveError | { readonly fault: 'saving' };

/** What an action answers when it has no copy. */
export const noCopy = ({ fault }: CopyError) =>
  ({ kind: fault === 'saving' ? 'saving' : 'safety-failed' }) as const;

/**
 * Never rejects. An error means there is no copy, and then nothing may be replaced. The waiting
 * saves come first: a copy without them would be followed by a second one.
 */
export async function saveSafetyBackup(
  run: SyncRun,
  reason: SafetyReason,
): Promise<Result<SafetyBackup, CopyError>> {
  try {
    const gate = writeGateOf(run.queryClient);
    if (!gate) return err({ fault: 'failed' });
    if (!(await gate.quiet(run.tracker))) return err({ fault: 'saving' });
    return await copyData(run, reason);
  } catch {
    return err({ fault: 'failed' });
  }
}
