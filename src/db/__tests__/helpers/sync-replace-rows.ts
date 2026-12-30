/** Restore a file, Erase All Data and Start Again of the table of plan §10, as cut rows. */
import { expect } from 'vitest';

import { removedFileName, safetyBackupFileName } from '@/domain/sync/drive-files';
import { utcMillis } from '@/domain';

import { getDevicePreference } from '../../repositories/device-preferences-repository';
import type { FakeDrive } from '../../testing/fake-drive';
import { deviceFiles, dataOf, entryIds, ownFileName } from './sync-data';
import type { Row } from './sync-cuts';
import {
  copiesFor,
  everywhere,
  filedMoney,
  heldMoney,
  literal,
  paid,
  startAtEpoch,
} from './sync-replace-checks';
import type { Device, World } from './sync-devices';
import { backupOf, deviceEpochs, epochMarker, noticeKinds } from './sync-scenarios';

type Backup = Awaited<ReturnType<typeof backupOf>>;

/** `again`: true when after the restart nothing happened and the person has to press again. */
export type ReplaceRow = Row & { again?(b: Device): Promise<boolean> };

/** `a` and `b` hold `later` and `old`; `backup` was made when there was only `old`. Epoch 3. */
export async function withOlderBackup(world: World) {
  startAtEpoch(world.drive, 3);
  const a = await world.device({ seed: [paid('old')] });
  const backup = await backupOf(a);
  await a.save('entry:later', [paid('later')]);
  await a.quiet();
  const b = await world.device();
  return { a, b, backup };
}

const restoring = new WeakMap<Device, { backup: Backup; deviceId: string }>();

export const tieId = (device: Device) =>
  getDevicePreference(device.database.client, 'syncDeviceId');

export const RESTORE: ReplaceRow = {
  async setUp(world) {
    const { a, b, backup } = await withOlderBackup(world);
    restoring.set(b, { backup, deviceId: (await tieId(b)) ?? '' });
    return { a, b };
  },
  act(b) {
    const held = restoring.get(b);
    if (!held) throw new Error('not set up');
    return b.database.sync.restore(held.backup, 0);
  },
  before: ['later', 'old'],
  after: ['old'],
  async again(b) {
    return b.status().job === null && (await entryIds(b)).includes('later');
  },
  async done(world, a, b) {
    await everywhere(world.drive, [a, b], ['old']);
    const marker = epochMarker(world.drive);
    expect(marker).toMatchObject([{ epoch: 4, erasedEpoch: 0 }]);
    const place = { epoch: '4', restoreId: marker[0]?.restoreId };
    expect(deviceEpochs(world.drive)).toEqual([place, place]);
    // The Restore's own copy, and the one of the other Device's take-over.
    for (const reason of ['restore', 'take-over'] as const) {
      const copies = copiesFor(world.drive, reason);
      expect(copies.length).toBeGreaterThan(0);
      for (const copy of copies) expect(copy).toEqual(literal(['later', 'old']));
    }
    expect(b.status().job).toBeNull();
    expect(b.status().tie).toEqual({ email: 'person@example.com' });
    expect(await tieId(b)).toBe(restoring.get(b)?.deviceId);
    expect(noticeKinds(a)).toEqual(['restored']);
  },
};

/** Files Erase All Data must delete beside the Device files (plan §10). */
export function seedOtherFiles(drive: FakeDrive) {
  drive.seed(safetyBackupFileName(utcMillis(0), 'extra'), '{}');
  drive.seed('notes.txt', 'not ours');
  drive.seed('v1-mcp-inbox-1.json', '{}');
}

export const fileNames = (drive: FakeDrive) =>
  drive
    .files()
    .map((file) => file.name)
    .sort();

/** The erase has ended: only the marker, and files of a cleared Device that hold nothing. */
export function erasedDrive(world: World, epoch = 1) {
  const others = fileNames(world.drive).filter((name) => !name.startsWith('v1-device-'));
  expect(others).toEqual(['v1-epoch.json']);
  for (const file of deviceFiles(world.drive)) expect(dataOf(file.text).entries).toEqual([]);
  expect(epochMarker(world.drive)).toMatchObject([{ epoch, erasedEpoch: epoch }]);
}

export const ERASE: ReplaceRow = {
  async setUp(world) {
    startAtEpoch(world.drive, 3);
    const a = await world.device({ seed: [paid('old')] });
    const b = await world.device();
    seedOtherFiles(world.drive);
    return { a, b };
  },
  act: (b) => b.database.sync.eraseAll(),
  before: ['old'],
  after: [],
  async again(b) {
    return b.status().job === null && (await entryIds(b)).length > 0;
  },
  async done(world, a, b) {
    expect(await entryIds(b)).toEqual([]);
    expect(b.status().job).toBeNull();
    erasedDrive(world, 4);
    // The other Device keeps its data and is told.
    expect(noticeKinds(a)).toEqual(['erased']);
    expect(await heldMoney(a)).toEqual(literal(['old']));
  },
};

const notices = ['erased', 'removed'];

/** Start Again: this Device's data is in Drive again, at the marker's place. */
async function startedAgain(world: World, b: Device) {
  expect(await heldMoney(b)).toEqual(literal(['old']));
  expect(await filedMoney(world.drive, b)).toEqual(literal(['old']));
  expect(noticeKinds(b)).toEqual([]);
  expect(b.status().job).toBeNull();
  const marker = epochMarker(world.drive)[0];
  const name = await ownFileName(b);
  const own = world.drive.files().find((file) => file.name === name);
  expect(own?.properties.epoch).toBe(String(marker?.epoch ?? 0));
  expect(own?.properties.restoreId).toBe(marker?.restoreId);
  expect(fileNames(world.drive).filter((one) => one.startsWith('v1-removed-'))).toEqual([]);
}

const startAgain = {
  act: (b: Device) => b.database.sync.startAgain(),
  before: ['old'],
  after: ['old'],
  again: (b: Device) => Promise.resolve(noticeKinds(b).some((kind) => notices.includes(kind))),
};

export const AFTER_ERASE: ReplaceRow = {
  ...startAgain,
  async setUp(world) {
    startAtEpoch(world.drive, 3);
    const a = await world.device({ seed: [paid('old')] });
    const b = await world.device();
    await a.database.sync.eraseAll();
    await a.quiet();
    await b.check();
    expect(noticeKinds(b)).toEqual(['erased']);
    return { a, b };
  },
  async done(world, _a, b) {
    await startedAgain(world, b);
    expect(epochMarker(world.drive)).toMatchObject([{ epoch: 4, erasedEpoch: 4 }]);
    // The cleared Device put nothing back.
    expect(deviceFiles(world.drive)).toHaveLength(1);
  },
};

export async function removeDevice(world: World, device: Device) {
  world.drive.seed(removedFileName((await tieId(device)) ?? ''), '{}');
}

export const AFTER_REMOVAL: ReplaceRow = {
  ...startAgain,
  async setUp(world) {
    startAtEpoch(world.drive, 3);
    const a = await world.device({ seed: [paid('old')] });
    const b = await world.device();
    await removeDevice(world, b);
    await b.check();
    expect(noticeKinds(b)).toEqual(['removed']);
    return { a, b };
  },
  async done(world, a, b) {
    await startedAgain(world, b);
    await everywhere(world.drive, [a, b], ['old']);
  },
};
