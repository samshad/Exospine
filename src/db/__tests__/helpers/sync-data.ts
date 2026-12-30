/** A person's saves and what is stored, on a `Device` and in the files of the fake Drive. */
import {
  type BackupData,
  type BackupEnvelope,
  buildDeleteBundle,
  type Entry,
  type EntryId,
  type MinorUnits,
  SYNCED_BACKUP_TABLES,
  utcMillis,
} from '@/domain';

import { computeBackupChecksum } from '../../snapshot/export-snapshot';
import { createEntryStatement, getEntry } from '../../repositories/entries-repository';
import { getDevicePreference } from '../../repositories/device-preferences-repository';
import { deleteBundleStatements } from '../../repositories/recently-deleted-repository';
import { testEntry } from '../../testing/entry-fixture';
import type { FakeDrive } from '../../testing/fake-drive';
import { type Device, tick } from './sync-devices';

/** An Entry of $12.00 from Cash, stamped `at`. */
export const entryOf = (id: string, at = 1000, over: Partial<Entry> = {}): Entry =>
  testEntry({
    id: id as EntryId,
    categoryId: null,
    title: id,
    createdAt: utcMillis(at),
    updatedAt: utcMillis(at),
    ...over,
  });

export const entryStatement = (id: string, at?: number, over?: Partial<Entry>) =>
  createEntryStatement(entryOf(id, at, over));

export const addEntry = (device: Device, id: string, at?: number, over?: Partial<Entry>) =>
  device.save(`entry:${id}`, [entryStatement(id, at, over)]);

/** A person's edit of title or amount (in cents), stamped `at`. */
export const editEntry = (
  device: Device,
  id: string,
  change: { title?: string; amount?: number | MinorUnits },
  at: number,
) =>
  device.save(`entry:${id}`, [
    {
      sql: 'UPDATE entries SET title = COALESCE(?, title), amount = COALESCE(?, amount), updated_at = ? WHERE id = ?',
      params: [change.title ?? null, change.amount ?? null, at, id],
    },
  ]);

/** Deletes into Recently Deleted at `at`, with the Delete Marker, as the app does. */
export async function deleteEntry(device: Device, id: string, at: number) {
  const entry = await getEntry(device.database.client, id as EntryId);
  if (!entry) throw new Error(`no entry ${id}`);
  const bundle = buildDeleteBundle(
    [{ type: 'entry', entry, categoryName: null }],
    utcMillis(at),
    `g-${id}`,
  );
  return device.save(`entry:${id}`, deleteBundleStatements(bundle));
}

export interface StoredEntry extends Record<string, string | number | null> {
  id: string;
  title: string;
  amount: number;
}

export const entries = (device: Device) =>
  device.query<StoredEntry>('SELECT id, title, amount FROM entries ORDER BY id');

export const entryIds = async (device: Device) => (await entries(device)).map((row) => row.id);

export const markers = (device: Device) =>
  device.query<{ table_name: string; row_id: string; deleted_at: number }>(
    'SELECT table_name, row_id, deleted_at FROM delete_markers ORDER BY table_name, row_id',
  );

/** The id Sync gave this Device; its file is `v1-device-<id>.json`. */
export async function ownFileName(device: Device) {
  const id = await getDevicePreference(device.database.client, 'syncDeviceId');
  if (id === null) throw new Error('this Device has no id');
  return `v1-device-${id}.json`;
}

export const deviceFiles = (drive: FakeDrive) =>
  drive.files().filter((file) => file.name.startsWith('v1-device-'));

export const dataOf = (text: string): BackupData => (JSON.parse(text) as BackupEnvelope).data;

/** What this Device's file in Drive holds now. */
export async function uploaded(drive: FakeDrive, device: Device): Promise<BackupData> {
  const name = await ownFileName(device);
  const found = deviceFiles(drive).filter((file) => file.name === name);
  if (found.length !== 1) throw new Error(`${String(found.length)} files named ${name}`);
  return dataOf(found[0]?.text ?? '');
}

export const uploadedIds = async (drive: FakeDrive, device: Device) =>
  (await uploaded(drive, device)).entries.map((row) => row.id).sort();

/**
 * Every column of every row of all synced tables, Delete Markers and Recently Deleted included,
 * in a fixed order: to compare two Devices, or one before and after.
 */
export async function holdings(device: Device) {
  const all: Record<string, string[]> = {};
  for (const table of SYNCED_BACKUP_TABLES) {
    const rows = await device.query(`SELECT * FROM ${table}`);
    all[table] = rows.map((row) => JSON.stringify(row, Object.keys(row).sort())).sort();
  }
  return all;
}

/** Each Device saves while none can reach Drive; then they go online and check in turn. */
export async function apart(devices: readonly Device[], work: () => Promise<unknown>) {
  for (const each of devices) each.net.setOffline(true);
  await work();
  for (const each of devices) await each.quiet();
  await tick();
  for (const each of devices) each.net.setOffline(false);
  for (const each of [...devices, ...devices]) await each.check();
}

/** A Device file's text with its data changed and its checksum made right again. */
export async function rewritten(text: string, change: (data: BackupData) => BackupData) {
  const envelope = JSON.parse(text) as BackupEnvelope;
  const data = change(envelope.data);
  return JSON.stringify({ ...envelope, data, checksum: await computeBackupChecksum(data) });
}
