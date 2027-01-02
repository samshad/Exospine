import type { BackupData } from '../../../snapshot/backup-schema';
import { columnsOf, type DeviceFile, type SyncColumns } from '../../device-file';
import type { NamedFile } from '../../currency-merge';
import { STARTER_IDS } from '../../starter-categories';
import { accountRow, bookRow, categoryRow, settingRow } from './rows';

export function emptyData(): BackupData {
  return {
    books: [],
    accounts: [],
    synced_settings: [],
    categories: [],
    entries: [],
    saved_titles: [],
    recently_deleted: [],
    delete_markers: [],
    custom_currencies: [],
    budgets: [],
    budget_category_limits: [],
    goals: [],
    loans: [],
    tax_rates: [],
    saved_reports: [],
    tax_filings: [],
    entry_attachments: [],
  };
}

export function withData(partial: Partial<BackupData>): BackupData {
  return { ...emptyData(), ...partial };
}

export const ALL_COLUMNS: SyncColumns = columnsOf(emptyData());

export function deviceFile(data: BackupData, columns: SyncColumns = ALL_COLUMNS): DeviceFile {
  return { data, columns };
}

export function namedFile(
  device: string,
  data: BackupData,
  columns: SyncColumns = ALL_COLUMNS,
): NamedFile {
  return { device, data, columns };
}

export function untouchedData(currency: string | null = 'CAD'): BackupData {
  const starters = [...STARTER_IDS].map((id, idx) =>
    categoryRow({ id, name: `Starter ${String(idx)}`, created_at: 100, updated_at: 100 }),
  );
  return withData({
    books: [bookRow({ id: 'home', created_at: 0, updated_at: 0 })],
    accounts: [
      accountRow({
        id: 'default',
        currency: currency ?? 'CAD',
        created_at: 100,
        updated_at: 100,
      }),
    ],
    categories: starters,
    synced_settings: currency ? [settingRow('mainCurrency', currency, 100)] : [],
  });
}

export function envelopeJson(
  data: unknown,
  over: {
    formatVersion?: number;
    migrations?: readonly string[];
    exportedAt?: number;
    appVersion?: string;
    checksum?: string;
  } = {},
): string {
  return JSON.stringify({
    formatVersion: over.formatVersion ?? 1,
    migrations: over.migrations ?? ['0001-init', '0520-sync-state'],
    exportedAt: over.exportedAt ?? 1_700_000_000_000,
    appVersion: over.appVersion ?? '1.0.0',
    checksum: over.checksum ?? '0'.repeat(64),
    data,
  });
}
