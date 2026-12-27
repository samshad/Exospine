import { type BackupReminderFacts, SYNCED_BACKUP_TABLES, storedMillis } from '@/domain';

import type { ReadClient } from '../client/db-client';
import type { DevicePreferenceKey } from './device-preferences-repository';

/** The two preferences the Backup Reminder reads, in the order its query binds them. */
const PREFERENCE_KEYS = [
  'lastBackupAt',
  'backupReminderSnoozedUntil',
] as const satisfies readonly DevicePreferenceKey[];

/** The Backup Reminder's one read (#23): both preferences, the earliest Entry, and the newest updated_at across the Backup's tables (delete markers and Recently Deleted included, so deletes count). */
export async function getBackupReminderFacts(client: ReadClient): Promise<BackupReminderFacts> {
  const newest = SYNCED_BACKUP_TABLES.map(
    (table) => `COALESCE((SELECT MAX(updated_at) FROM ${table}), 0)`,
  ).join(', ');
  const rows = await client.query<Record<string, string | number | null>>(
    `SELECT
       (SELECT value FROM device_preferences WHERE key = ?) AS last_backup_at,
       (SELECT value FROM device_preferences WHERE key = ?) AS snoozed_until,
       (SELECT MIN(created_at) FROM entries) AS first_entry_at,
       MAX(${newest}) AS newest_change_at`,
    [...PREFERENCE_KEYS],
  );
  const row = rows[0];
  const newestChange = storedMillis(row?.newest_change_at ?? null);
  return {
    lastBackupAt: storedMillis(row?.last_backup_at ?? null),
    firstEntryAt: storedMillis(row?.first_entry_at ?? null),
    newestChangeAt: newestChange === 0 ? null : newestChange,
    snoozedUntil: storedMillis(row?.snoozed_until ?? null),
  };
}
