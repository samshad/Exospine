import { SYNCED_BACKUP_TABLES } from '@/domain';

import type { Statement } from '../client/db-client';
import { setDevicePreferenceStatement } from '../repositories/device-preferences-repository';
import { saveKeys } from '../save/save-keys';
import type { SaveTracker } from '../save/save-tracker';
import { saveThroughTracker } from '../save/save-write';
import { HOME_BOOK_SQL } from '../schema/home-book';
import { replacingData } from './data-watch';

/**
 * Every synced table (Budgets, Category Limits, Goals and Loans included) plus the local-only
 * tables. `sync_state` comes first: without its `recording` the triggers note nothing of the rest.
 */
const LOCAL_TABLES = [
  'sync_state',
  ...SYNCED_BACKUP_TABLES,
  'device_preferences',
  'sync_changes',
] as const;

/** Empties one local table. */
export function clearTableStatement(table: string): Statement {
  return { sql: `DELETE FROM ${table}` };
}

/**
 * SQL statements that wipe all local ledger, settings, Sync and device preference tables, and
 * make the built-in Home Book again.
 */
export function clearDeviceStatements(): readonly Statement[] {
  return [
    ...LOCAL_TABLES.map(clearTableStatement),
    { sql: HOME_BOOK_SQL },
    // In the clear's own transaction: the file keeps the deleted words until a VACUUM.
    setDevicePreferenceStatement('compactPending', '1'),
  ];
}

/**
 * Clears all local SQLite data and `device_preferences` on this Device. It is tried once. Stored,
 * it drops the changes that waited and resets the persisted counters; a change made while it ran
 * stays.
 */
export async function clearThisDevice(tracker: SaveTracker): Promise<void> {
  await replacingData(tracker, () =>
    saveThroughTracker(tracker, saveKeys.deviceClear, clearDeviceStatements()),
  );
  if (tracker.getState().unsavedCount === 0) tracker.reset();
  else tracker.dismissLost();
}
