/** Restore a file, Erase All Data and Start Again of the table of plan §10, as cut rows. */
import { expect } from 'vitest';

import { removedFileName, safetyBackupFileName } from '@/domain/sync/drive-files';
import { utcMillis } from '@/domain';

import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../../repositories/device-preferences-repository';
import type { FakeDrive } from '../../testing/fake-drive';
import { deviceFiles, dataOf, entryIds } from './sync-data';
import type { Row } from './sync-row';
import { AMOUNTS, heldMoney, literal, paid, startAtEpoch } from './sync-replace-checks';
import type { Device, World } from './sync-devices';
import { backupOf, behindBack, epochMarker, noticeKinds, restoreOn } from './sync-scenarios';

type Backup = Awaited<ReturnType<typeof backupOf>>;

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

const BOTH = { later: AMOUNTS.later, old: AMOUNTS.old };
const OLD = { old: AMOUNTS.old };
const jobNull = async (device: Device, held: string) =>
  device.status().job === null && (await entryIds(device)).includes(held);

const NAME = 'Study laptop';

export const RESTORE: Row = {
  async setUp(world) {
    const { a, b, backup } = await withOlderBackup(world);
    await b.save('preference:name', [setDevicePreferenceStatement('syncDeviceName', NAME)]);
    await b.quiet();
    restoring.set(b, { backup, deviceId: (await tieId(b)) ?? '' });
    return { a, b };
  },
  act: [
    {
      on: 'b',
      run(b) {
        const held = restoring.get(b);
        if (!held) throw new Error('not set up');
        return b.database.sync.restore(held.backup, 0);
      },
    },
  ],
  faulted: 'b',
  before: { a: BOTH, b: BOTH },
  after: { a: OLD, b: OLD },
  question: null,
  epoch: 4,
  safety: [
    { reason: 'restore', of: 'b' },
    { reason: 'take-over', of: 'a' },
  ],
  steps: { requests: 12, writes: 3 },
  again: (b) => jobNull(b, 'later'),
  async done(_, { a, b }) {
    expect(b.status().job).toBeNull();
    expect(b.status().tie).toEqual({ email: 'person@example.com' });
    expect(await tieId(b)).toBe(restoring.get(b)?.deviceId);
    expect(await getDevicePreference(b.database.client, 'syncDeviceName')).toBe(NAME);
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
  // The one file a cleared Device may leave holds nothing of the person: only the Books.
  const left = deviceFiles(world.drive);
  expect(left.length).toBeLessThanOrEqual(1);
  for (const file of left) {
    for (const [table, rows] of Object.entries(dataOf(file.text))) {
      if (table !== 'books') expect(rows, table).toEqual([]);
    }
  }
  expect(epochMarker(world.drive)).toMatchObject([{ epoch, erasedEpoch: epoch }]);
}

export const ERASE: Row = {
  async setUp(world) {
    startAtEpoch(world.drive, 3);
    const a = await world.device({ seed: [paid('old')] });
    const b = await world.device();
    seedOtherFiles(world.drive);
    return { a, b };
  },
  act: [{ on: 'b', run: (b) => b.database.sync.eraseAll() }],
  faulted: 'b',
  before: { a: OLD, b: OLD },
  after: { a: OLD, b: {} },
  question: null,
  epoch: 4,
  places: { a: 3, b: 0 },
  safety: [],
  // `b` is cleared, `a` keeps its data.
  devicesMayDiffer: true,
  steps: { requests: 14, writes: 3 },
  again: (b) => jobNull(b, 'old'),
  // A cut between the clear and the sign-out may leave an empty file of the cleared Device.
  async end(world, { a, b }) {
    expect(await entryIds(b)).toEqual([]);
    expect(b.status().job).toBeNull();
    erasedDrive(world, 4);
    // The other Device keeps its data and is told.
    expect(noticeKinds(a)).toEqual(['erased']);
    expect(await heldMoney(a)).toEqual(literal(['old']));
  },
};

/** Start Again: pressed again while its notice still shows; no removed-marker, no job. */
const startAgain = {
  act: [{ on: 'b', run: (b: Device) => b.database.sync.startAgain() }],
  faulted: 'b',
  question: null,
  safety: [],
  again: (b: Device) =>
    Promise.resolve(noticeKinds(b).some((kind) => kind === 'erased' || kind === 'removed')),
  done(world: World, { b }: { b: Device }) {
    expect(noticeKinds(b)).toEqual([]);
    expect(b.status().job).toBeNull();
    expect(fileNames(world.drive).filter((one) => one.startsWith('v1-removed-'))).toEqual([]);
  },
} as const;

export const AFTER_ERASE: Row = {
  ...startAgain,
  steps: { requests: 7, writes: 2 },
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
  before: { a: {}, b: OLD },
  after: { a: {}, b: OLD },
  devicesMayDiffer: true,
  epoch: 4,
  places: { a: 0, b: 4 },
  // The cleared Device puts nothing back.
  files: ['b'],
};

export async function removeDevice(world: World, device: Device) {
  world.drive.seed(removedFileName((await tieId(device)) ?? ''), '{}');
}

/** `a` restored the older Backup while `b` was away, and then `b` was removed. */
export const REMOVED_BEHIND: Row = {
  ...startAgain,
  steps: { requests: 15, writes: 2 },
  async setUp(world) {
    const { a, b, backup } = await withOlderBackup(world);
    await behindBack(b, () => restoreOn(a, backup));
    await removeDevice(world, b);
    await b.check();
    expect(noticeKinds(b)).toEqual(['removed']);
    return { a, b };
  },
  before: { a: OLD, b: BOTH },
  after: { a: OLD, b: OLD },
  epoch: 4,
  safety: [{ reason: 'take-over', of: 'b' }],
  done(world, { b }) {
    expect(noticeKinds(b)).toEqual(['restored']);
    expect(b.status().job).toBeNull();
    expect(fileNames(world.drive).filter((one) => one.startsWith('v1-removed-'))).toEqual([]);
  },
};

export const AFTER_REMOVAL: Row = {
  ...startAgain,
  steps: { requests: 6, writes: 0 },
  async setUp(world) {
    startAtEpoch(world.drive, 3);
    const a = await world.device({ seed: [paid('old')] });
    const b = await world.device();
    await removeDevice(world, b);
    await b.check();
    expect(noticeKinds(b)).toEqual(['removed']);
    return { a, b };
  },
  before: { a: OLD, b: OLD },
  after: { a: OLD, b: OLD },
  epoch: 3,
};
