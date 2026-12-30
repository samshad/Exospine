import {
  BACKUP_FORMAT_VERSION,
  BACKUP_TABLE_SPECS,
  type BackupData,
  type BackupEnvelope,
  type BackupTableName,
  canonicalizeBackupData,
  SYNCED_BACKUP_TABLES,
} from '@/domain';
import { APP_VERSION } from '@/shared/lib/app-version';
import { deviceNow } from '@/shared/lib/device-clock';

import type { ReadClient, SqlValue } from '../client/db-client';

/** The column list of each of the 16 synced tables, from its row spec (excludes `device_preferences`). */
export const SYNCED_TABLE_COLUMNS = Object.fromEntries(
  SYNCED_BACKUP_TABLES.map((table) => [table, Object.keys(BACKUP_TABLE_SPECS[table])]),
) as unknown as Readonly<Record<BackupTableName, readonly string[]>>;

export interface BuildBackupSnapshotOptions {
  readonly exportedAt?: number;
  readonly appVersion?: string;
}

/** Computes a lowercase hex Web Crypto SHA-256 digest over canonicalized `BackupData`. */
export async function computeBackupChecksum(
  data: BackupData | Record<string, unknown>,
): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalizeBackupData(data));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The rows of the 16 synced tables, as a Backup holds them. */
export async function readSyncedData(client: ReadClient): Promise<BackupData> {
  const tableEntries = await Promise.all(
    SYNCED_BACKUP_TABLES.map(async (table) => {
      const cols = SYNCED_TABLE_COLUMNS[table].join(', ');
      const rows = await client.query<Record<string, SqlValue>>(
        `SELECT ${cols} FROM ${table} ORDER BY rowid ASC`,
      );
      return [table, rows] as const;
    }),
  );

  return Object.fromEntries(tableEntries) as unknown as BackupData;
}

/** Exports all 16 synced tables and sorted `schema_migrations.id[]` as an ADR 0023 v1 snapshot. */
export async function buildBackupSnapshot(
  client: ReadClient,
  options?: BuildBackupSnapshotOptions,
): Promise<BackupEnvelope> {
  const migrationRows = await client.query<{ id: string }>(
    'SELECT id FROM schema_migrations ORDER BY id ASC',
  );
  const migrations = migrationRows.map((row) => row.id);

  const data = await readSyncedData(client);
  const checksum = await computeBackupChecksum(data);

  return {
    formatVersion: BACKUP_FORMAT_VERSION,
    migrations,
    exportedAt: options?.exportedAt ?? deviceNow(),
    appVersion: options?.appVersion ?? APP_VERSION,
    checksum,
    data,
  };
}
