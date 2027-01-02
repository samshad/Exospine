import type { CivilDate } from '../dates/civil-date';
import { err, ok, type Result } from '../result';
import type { BackupData } from './backup-row-schemas';
import { parseRowWithSpec } from './backup-row-fields';
import { BACKUP_TABLE_SPECS } from './backup-row-specs';

export {
  type BackupReferenceError,
  resolveRestoredPrimaryAccountId,
  validateRestoredReferences,
} from './backup-references';
export { type RepairedBackupData, repairBackupLinks } from './backup-repair';
export { BACKUP_TABLE_SPECS };
export type {
  BackupAccountRow,
  BackupBookRow,
  BackupBudgetLimitRow,
  BackupBudgetRow,
  BackupCategoryRow,
  BackupCustomCurrencyRow,
  BackupData,
  BackupDeleteMarkerRow,
  BackupEntryRow,
  BackupRecentlyDeletedRow,
  BackupSavedTitleRow,
  BackupSyncedSettingRow,
  BackupTaxRateRow,
} from './backup-row-schemas';
export type { BackupEntryAttachmentRow } from './entry-attachment-row-spec';
export type { BackupSavedReportRow } from './saved-report-row-spec';
export type { BackupTaxFilingRow } from './tax-filing-row-spec';

export const BACKUP_FORMAT_VERSION = 1;

/** What a file that is not an Exospine Backup is refused with. */
export const UNSUPPORTED_FILE_TEXT = 'Unsupported file';

/** 100 MiB cap for local Backup files (ADR 0023). */
export const MAX_BACKUP_BYTES = 100 * 1024 * 1024;

/** The synced tables in Backup snapshots; `device_preferences` is excluded. */
export const SYNCED_BACKUP_TABLES = [
  'books',
  'accounts',
  'synced_settings',
  'categories',
  'entries',
  'saved_titles',
  'recently_deleted',
  'delete_markers',
  'custom_currencies',
  'budgets',
  'budget_category_limits',
  'goals',
  'loans',
  'tax_rates',
  'saved_reports',
  'tax_filings',
  'entry_attachments',
] as const;

export type BackupTableName = (typeof SYNCED_BACKUP_TABLES)[number];

export interface BackupEnvelope {
  readonly formatVersion: number;
  readonly migrations: readonly string[];
  readonly exportedAt: number;
  readonly appVersion: string;
  readonly checksum: string;
  readonly data: BackupData;
}

export type BackupKind = 'backup' | 'safety-backup';

export interface ValidateBackupEnvelopeOptions {
  readonly byteLength?: number;
  readonly knownMigrationIds?: readonly string[];
}

export interface BackupEnvelopeError {
  readonly code: 'file-too-large' | 'unsupported-version' | 'invalid-envelope' | 'invalid-row';
  readonly message: string;
}

const CHECKSUM_HEX = /^[0-9a-f]{64}$/i;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function canonicalizeValue(value: unknown): string {
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol') {
    return 'null';
  }
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeValue(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const pairs: string[] = [];
  for (const key of keys) {
    const entry = record[key];
    if (entry === undefined || typeof entry === 'function' || typeof entry === 'symbol') continue;
    pairs.push(`${JSON.stringify(key)}:${canonicalizeValue(entry)}`);
  }
  return `{${pairs.join(',')}}`;
}

/** Deterministic canonical JSON serialization for SHA-256 checksum computation. */
export function canonicalizeBackupData(data: unknown): string {
  return canonicalizeValue(data);
}

function parseTableRows<K extends BackupTableName>(
  rawData: Record<string, unknown>,
  table: K,
): Result<BackupData[K], BackupEnvelopeError> {
  const rawRows = rawData[table];
  if (rawRows === undefined) return ok([] as BackupData[K]);
  if (!Array.isArray(rawRows)) {
    return err({ code: 'invalid-row', message: `Invalid table "${table}"` });
  }
  const spec = BACKUP_TABLE_SPECS[table];
  const rows: Record<string, unknown>[] = [];
  for (const rawRow of rawRows) {
    const parsed = parseRowWithSpec(rawRow, spec);
    if (parsed === null) {
      return err({ code: 'invalid-row', message: `Invalid row in "${table}"` });
    }
    rows.push(parsed);
  }
  return ok(rows as unknown as BackupData[K]);
}

function parseBackupData(
  rawData: Record<string, unknown>,
): Result<BackupData, BackupEnvelopeError> {
  const out: Partial<Record<BackupTableName, readonly unknown[]>> = {};
  for (const table of SYNCED_BACKUP_TABLES) {
    const parsed = parseTableRows(rawData, table);
    if (!parsed.ok) return parsed;
    out[table] = parsed.value;
  }
  return ok(out as unknown as BackupData);
}

/** Validates an ADR 0023 v1 Backup envelope, size cap, migrations allowlist, and row shapes. */
export function validateBackupEnvelope(
  raw: unknown,
  options?: ValidateBackupEnvelopeOptions,
): Result<BackupEnvelope, BackupEnvelopeError> {
  if (options?.byteLength !== undefined && options.byteLength > MAX_BACKUP_BYTES) {
    return err({ code: 'file-too-large', message: 'file is larger than 100 MB' });
  }
  if (!isPlainObject(raw)) {
    return err({ code: 'invalid-envelope', message: UNSUPPORTED_FILE_TEXT });
  }
  const { formatVersion, migrations, exportedAt, appVersion, checksum, data } = raw;
  if (
    typeof formatVersion === 'number' &&
    Number.isInteger(formatVersion) &&
    formatVersion > BACKUP_FORMAT_VERSION
  ) {
    return err({
      code: 'unsupported-version',
      message: 'backup was created by a newer version of Exospine',
    });
  }
  if (formatVersion !== BACKUP_FORMAT_VERSION) {
    return err({ code: 'invalid-envelope', message: UNSUPPORTED_FILE_TEXT });
  }
  if (
    !Array.isArray(migrations) ||
    migrations.some((m): m is unknown => typeof m !== 'string' || m.trim() === '')
  ) {
    return err({ code: 'invalid-envelope', message: UNSUPPORTED_FILE_TEXT });
  }
  const typedMigrations = migrations as string[];
  if (options?.knownMigrationIds !== undefined) {
    const known = new Set(options.knownMigrationIds);
    if (typedMigrations.some((m) => !known.has(m))) {
      return err({
        code: 'unsupported-version',
        message: 'backup was created by a newer version of Exospine',
      });
    }
  }
  if (typeof exportedAt !== 'number' || !Number.isInteger(exportedAt) || exportedAt < 0) {
    return err({ code: 'invalid-envelope', message: UNSUPPORTED_FILE_TEXT });
  }
  if (typeof appVersion !== 'string' || appVersion.trim() === '') {
    return err({ code: 'invalid-envelope', message: UNSUPPORTED_FILE_TEXT });
  }
  if (typeof checksum !== 'string' || !CHECKSUM_HEX.test(checksum)) {
    return err({ code: 'invalid-envelope', message: UNSUPPORTED_FILE_TEXT });
  }
  if (!isPlainObject(data)) {
    return err({ code: 'invalid-envelope', message: UNSUPPORTED_FILE_TEXT });
  }
  const parsedData = parseBackupData(data);
  if (!parsedData.ok) return parsedData;

  return ok({
    formatVersion: BACKUP_FORMAT_VERSION,
    migrations: typedMigrations,
    exportedAt,
    appVersion,
    checksum,
    data: parsedData.value,
  });
}

/** Dated filename for a local Backup or Safety Backup (ADR 0023). */
export function backupFilename(kind: BackupKind, date: CivilDate): string {
  return kind === 'safety-backup'
    ? `exospine-safety-backup-${date}.json`
    : `exospine-backup-${date}.json`;
}
