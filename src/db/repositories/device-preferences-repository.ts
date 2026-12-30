import type { ReadClient, Statement } from '../client/db-client';
import type { SqlFragment } from './sql-fragment';

/** Per-Device settings, never synced (02 §2.18). Grows as tickets add keys. */
export type DevicePreferenceKey =
  | 'backupReminderSnoozedUntil'
  | 'budgetBreakdownEmpty'
  | 'budgetBreakdownSubs'
  | 'budgetHistoryChart'
  | 'budgetTotalDisplay'
  | 'budgetTrajectoryMode'
  | 'budgetTrajectoryPrior'
  | 'budgetTrajectoryRange'
  | 'compactPending'
  | 'countedBalances'
  | 'customReportLast'
  | 'customReportPanel'
  | `budgetWatched:${string}`
  | 'goalTotalDisplay'
  | 'loanHeroShows'
  | 'lastBackupAt'
  | 'onboardingDone'
  | 'primaryAccountId'
  | 'syncDeviceId'
  | 'syncDeviceName'
  | 'syncTie';

export async function listDevicePreferences(
  client: ReadClient,
): Promise<ReadonlyMap<string, string>> {
  const rows = await client.query<{ key: string; value: string }>(
    'SELECT key, value FROM device_preferences',
  );
  return new Map(rows.map((row) => [row.key, row.value]));
}

export async function getDevicePreference(
  client: ReadClient,
  key: DevicePreferenceKey,
): Promise<string | null> {
  const rows = await client.query<{ value: string }>(
    'SELECT value FROM device_preferences WHERE key = ?',
    [key],
  );
  return rows[0]?.value ?? null;
}

/** Sets one preference; with `guard`, only while that SQL condition holds (in the same batch). */
export function setDevicePreferenceStatement(
  key: DevicePreferenceKey,
  value: string,
  guard: SqlFragment = { sql: '1', params: [] },
): Statement {
  return {
    sql: `INSERT INTO device_preferences (key, value) SELECT ?, ? WHERE ${guard.sql}
      ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    params: [key, value, ...guard.params],
  };
}

/** Stores a preference only while the key holds nothing. */
export function addDevicePreferenceStatement(key: DevicePreferenceKey, value: string): Statement {
  return {
    sql: 'INSERT INTO device_preferences (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING',
    params: [key, value],
  };
}

export function deleteDevicePreferenceStatement(key: DevicePreferenceKey): Statement {
  return { sql: 'DELETE FROM device_preferences WHERE key = ?', params: [key] };
}
