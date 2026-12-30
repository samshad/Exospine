/** The states from which the rows of plan §10 start, on two Devices of one fake Drive. */
import { buildDeleteBundle, type EntryId, utcMillis } from '@/domain';

import { getEntry } from '../../repositories/entries-repository';
import { deleteBundleStatements } from '../../repositories/recently-deleted-repository';
import { readUploadCopy } from '../../repositories/sync-state-repository';
import type { FakeDrive } from '../../testing/fake-drive';
import { dataOf, deviceFiles, entryIds, entryStatement } from './sync-data';
import type { Device, World } from './sync-devices';

/** `a` has `rent` in Drive; `b` has its own `tea` and is asked Combine or Replace. */
export async function joinChoice(world: World) {
  const a = await world.device({ seed: [entryStatement('rent')] });
  const b = await world.device({ seed: [entryStatement('tea')] });
  return { a, b };
}

/** `b` has nothing a person made and has not yet looked at Drive. */
export async function untouched(world: World) {
  const a = await world.device({ seed: [entryStatement('rent')] });
  const b = await world.device({ connect: false });
  return { a, b };
}

export const numbered = (count: number, from = 1) =>
  Array.from({ length: count }, (_, at) => `e${String(at + from).padStart(2, '0')}`);

/** One delete of all these Entries into Recently Deleted, stamped `at`. */
export async function deleteMany(device: Device, ids: readonly string[], at = 5000) {
  const items = [];
  for (const id of ids) {
    const entry = await getEntry(device.database.client, id as EntryId);
    if (!entry) throw new Error(`no entry ${id}`);
    items.push({ type: 'entry' as const, entry, categoryName: null });
  }
  const bundle = buildDeleteBundle(items, utcMillis(at), `g-${ids[0] ?? ''}`);
  await device.save('entry:delete-many', deleteBundleStatements(bundle));
}

/** `b` looks at Drive again only when `check` is called, after `a` has done `work`. */
export async function behindBack(b: Device, work: () => Promise<unknown>) {
  b.net.setOffline(true);
  await work();
  b.net.setOffline(false);
}

/** `a` removed `gone` of the `total` Entries both had; `b` has not looked yet. */
export async function removedElsewhere(world: World, total: number, gone: number) {
  const ids = numbered(total);
  const a = await world.device({ seed: ids.map((id) => entryStatement(id)) });
  const b = await world.device();
  await behindBack(b, async () => {
    await deleteMany(a, ids.slice(0, gone));
    await a.quiet();
  });
  return { a, b, ids, kept: ids.slice(gone) };
}

export const backupOf = async (device: Device) =>
  (await readUploadCopy(device.database.client)).snapshot;

/** A tied Device's Restore of a file, as the Restore box does it. */
export async function restoreOn(device: Device, envelope: Awaited<ReturnType<typeof backupOf>>) {
  const result = await device.database.sync.restore(envelope, 0);
  await device.quiet();
  return result;
}

/** `a` restored a Backup made before `later`; `b` holds both and has not looked yet. */
export async function restoredElsewhere(world: World) {
  const a = await world.device({ seed: [entryStatement('old')] });
  const backup = await backupOf(a);
  await a.save('entry:later', [entryStatement('later')]);
  await a.quiet();
  const b = await world.device();
  await behindBack(b, async () => {
    await restoreOn(a, backup);
  });
  return { a, b };
}

export const safetyFiles = (drive: FakeDrive) =>
  drive.files().filter((file) => file.name.startsWith('v1-backup-safety-'));

export const safetyIds = (drive: FakeDrive) =>
  safetyFiles(drive).map((file) =>
    dataOf(file.text)
      .entries.map((row) => row.id)
      .sort(),
  );

export const epochMarker = (drive: FakeDrive) => {
  const found = drive.files().filter((file) => file.name === 'v1-epoch.json');
  return found.map(
    (file) =>
      JSON.parse(file.text) as { epoch: number; restoreId: string; erasedEpoch: number },
  );
};

export const deviceEpochs = (drive: FakeDrive) =>
  deviceFiles(drive).map((file) => ({
    epoch: file.properties['epoch'],
    restoreId: file.properties['restoreId'],
  }));

export const noticeKinds = (device: Device) => device.status().notices.map((one) => one.kind);

/** The same Entries on both, and no Entry twice. */
export const bothHave = async (a: Device, b: Device) => [await entryIds(a), await entryIds(b)];
