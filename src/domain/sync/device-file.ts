import { BACKUP_TABLE_SPECS } from '../snapshot/backup-row-specs';
import type { BackupData } from '../snapshot/backup-row-schemas';
import {
  BACKUP_FORMAT_VERSION,
  type BackupTableName,
  SYNCED_BACKUP_TABLES,
  validateBackupEnvelope,
} from '../snapshot/backup-schema';
import { schemaVersionOf } from './drive-files';

/** The columns a file's rows really have; a table without rows lists every column. */
export type SyncColumns = Readonly<Record<BackupTableName, ReadonlySet<string>>>;

/** Another Device's data as the merge takes it. */
export interface DeviceFile {
  readonly data: BackupData;
  readonly columns: SyncColumns;
}

export type DeviceFileRead =
  /** `checksum` is what the file says of `signed`, its data as written. */
  | {
      readonly kind: 'ok';
      readonly file: DeviceFile;
      readonly checksum: string;
      readonly signed: Record<string, unknown>;
    }
  /** `found` and `supported` are the highest migration numbers of the file and of this app. */
  | { readonly kind: 'newer'; readonly found: number; readonly supported: number }
  | { readonly kind: 'damaged' };

const DAMAGED: DeviceFileRead = { kind: 'damaged' };

const isObject = (value: unknown): value is object =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const fieldOf = (value: unknown, name: string): unknown =>
  isObject(value) ? Reflect.get(value, name) : undefined;

/**
 * `parseRowWithSpec` fills a column that a row lacks with `null` or 0, so this looks at the file
 * as written: a column counts only when every row of its table has it.
 */
export function columnsOf(rawData: unknown): SyncColumns {
  const columns = (table: BackupTableName): ReadonlySet<string> => {
    const rows = fieldOf(rawData, table);
    const list: readonly unknown[] = Array.isArray(rows) ? rows : [];
    return new Set(
      Object.keys(BACKUP_TABLE_SPECS[table]).filter((column) =>
        list.every((row) => isObject(row) && Object.hasOwn(row, column)),
      ),
    );
  };
  const out = new Map(SYNCED_BACKUP_TABLES.map((table) => [table, columns(table)]));
  return Object.fromEntries(out) as SyncColumns;
}

/** Reads a Device file. The checksum needs Web Crypto and is not looked at here. */
export function readDeviceFile(text: string, knownMigrationIds: readonly string[]): DeviceFileRead {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return DAMAGED;
  }
  const checked = validateBackupEnvelope(raw, { knownMigrationIds });
  if (checked.ok) {
    // A valid envelope has `data` as an object.
    const signed = fieldOf(raw, 'data') as Record<string, unknown>;
    return {
      kind: 'ok',
      file: { data: checked.value.data, columns: columnsOf(signed) },
      checksum: checked.value.checksum.toLowerCase(),
      signed,
    };
  }
  if (checked.error.code !== 'unsupported-version') return DAMAGED;
  const migrations = fieldOf(raw, 'migrations');
  const ids = Array.isArray(migrations)
    ? migrations.filter((id): id is string => typeof id === 'string')
    : [];
  const format = fieldOf(raw, 'formatVersion');
  const newerFormat = typeof format === 'number' && format > BACKUP_FORMAT_VERSION;
  const supported = schemaVersionOf(knownMigrationIds);
  // A newer format may list no migration this app can count.
  const found = schemaVersionOf(ids) || (newerFormat ? format : 0);
  return { kind: 'newer', found, supported };
}
