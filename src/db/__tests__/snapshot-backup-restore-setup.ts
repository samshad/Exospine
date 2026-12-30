import {
  type BackupData,
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReport,
  type SavedReportId,
  utcMillis,
} from '@/domain';

import { buildBackupSnapshot, computeBackupChecksum } from '../snapshot/export-snapshot';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

export async function openReadyDatabase() {
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: createMemoryClient,
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  return result.database;
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const reportState = (search: string): CustomReportState => ({
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: { ...EMPTY_REPORT_FILTER, search },
  view: DEFAULT_VIEW_SETTINGS,
});

export const saved = (id: string, name: string, search: string): SavedReport => ({
  id: id as SavedReportId,
  name,
  state: reportState(search),
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
});

export const listRows = (db: Awaited<ReturnType<typeof openReadyDatabase>>) =>
  db.client.query<{ id: string; name: string; filter: string; sort_order: number }>(
    'SELECT id, name, filter, sort_order FROM saved_reports ORDER BY id',
  );

export async function sealed(db: Awaited<ReturnType<typeof openReadyDatabase>>, edit: BackupData) {
  const base = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
  return JSON.stringify({ ...base, data: edit, checksum: await computeBackupChecksum(edit) });
}
