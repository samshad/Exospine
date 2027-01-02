/** The one write of a Restore, for a Device with and without an Account Tie. */
import {
  type AccountId,
  customReportStateJson,
  hasBound,
  olderTypedMarksOf,
  parseCustomReportStateText,
  resolveRestoredPrimaryAccountId,
  stampBounds,
} from '@/domain';
import type { BackupData } from '@/domain/snapshot/backup-row-schemas';

import type { ReadClient, Statement } from '../client/db-client';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { getFormattingSettings } from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import { saveThroughTracker } from '../save/save-write';
import type { Database } from '../startup/start-database';
import { replacingData } from './data-watch';
import { buildRestoreStatements } from './restore-statements';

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

export type RestoreWritten =
  | { readonly kind: 'written'; readonly primaryAccountId: AccountId | null }
  /** A read before the write failed, or `stopped` said yes: nothing was sent. */
  | { readonly kind: 'unread' }
  | {
      readonly kind: 'failed';
      readonly error: unknown;
      readonly primaryAccountId: AccountId | null;
    };

export interface RestoreAround {
  /** Run in the same transaction, before and after the Restore's own statements. */
  readonly before?: readonly Statement[];
  readonly after?: readonly Statement[];
  /** Looked at after the last read. */
  readonly stopped?: () => boolean;
}

export async function writeRestore(
  { client, tracker }: Pick<Database, 'client' | 'tracker'>,
  data: BackupData,
  { before = [], after = [], stopped }: RestoreAround = {},
): Promise<RestoreWritten> {
  let rawPrimary: string | null;
  let reportMarks: Statement[];
  try {
    rawPrimary = await getDevicePreference(client, 'primaryAccountId');
    reportMarks = await keepLastReportMarks(client);
  } catch {
    return { kind: 'unread' };
  }
  const current = rawPrimary === null ? null : (rawPrimary as AccountId);
  const primaryAccountId = resolveRestoredPrimaryAccountId(data.accounts, current);
  const statements = [
    ...before,
    ...buildRestoreStatements({ data }, current, primaryAccountId),
    ...reportMarks,
    ...after,
  ];
  if (stopped?.()) return { kind: 'unread' };
  try {
    await replacingData(tracker, () =>
      saveThroughTracker(tracker, saveKeys.backupRestore, statements),
    );
  } catch (error) {
    return { kind: 'failed', error, primaryAccountId };
  }
  return { kind: 'written', primaryAccountId };
}
