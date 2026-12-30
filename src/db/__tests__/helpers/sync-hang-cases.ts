/** The six actions of plan §10 that wait for a save: set-up, one press, and the full result. */
import { renderHook } from '@testing-library/react';
import { expect, vi } from 'vitest';

import { SavingClearError, useClearDevice } from '../../hooks/use-clear-device';
import { SavingRestoreError, useBackupRestore } from '../../hooks/use-backup-restore';
import { useEraseAllData } from '../../hooks/use-erase-all-data';
import { wrapperFor } from '../../testing/query-wrapper';
import { amountsOf, copiesSince, copyAmounts } from './sync-actions';
import { changesWaiting } from './sync-clear';
import { deviceFiles, ownFileName, uploaded } from './sync-data';
import type { Device, World } from './sync-devices';
import { paid, startAtEpoch } from './sync-replace-checks';
import { erasedDrive, removeDevice, withOlderBackup } from './sync-replace-rows';
import { epochMarker, joinChoiceAfterRestore, noticeKinds, safetyFiles } from './sync-scenarios';

export interface Pair {
  a: Device;
  b: Device;
}

export interface HangCase {
  name: string;
  /** `b` is the Device that presses. `downloaded` counts Safety Backups saved on it. */
  setUp(
    world: World,
  ): Promise<Pair & { press: () => Promise<unknown>; downloaded: ReturnType<typeof vi.fn> }>;
  givenUp: (answer: unknown) => void;
  /** The late save goes to Drive by itself; false while a question keeps this Device out. */
  uploads: boolean;
  /** Between the late save and the second press. */
  before2?(pair: Pair): Promise<void>;
  /** The second press's answer and whole outcome; `old` are the Safety Backups made before it. */
  done(world: World, pair: Pair, answer: unknown, old: ReadonlySet<string>): Promise<void>;
}

const hookOn = <Result>(device: Device, hook: () => Result) =>
  renderHook(hook, { wrapper: wrapperFor(device.database, device.queryClient) }).result;
const thrown = (error: unknown) => error;

/** Id to cents, of a Device's own file. */
export const filed = async (world: World, device: Device) =>
  Object.fromEntries(
    (await uploaded(world.drive, device)).entries.map((row) => [row.id, row.amount]),
  );

/** Each new Safety Backup: its reason and money. */
const newCopies = (world: World, old: ReadonlySet<string>) =>
  copiesSince(world, old)
    .map((file) => ({ reason: file.properties.reason, money: copyAmounts(file.text) }))
    .sort((x, y) => String(x.reason).localeCompare(String(y.reason)));

async function both(world: World, { a, b }: Pair, money: Record<string, number>) {
  for (const each of [a, b]) {
    expect(await amountsOf(each)).toEqual(money);
    expect(await filed(world, each)).toEqual(money);
  }
  expect(deviceFiles(world.drive)).toHaveLength(2);
}

const saving = (answer: unknown) => {
  expect(answer).toEqual({ kind: 'saving' });
};

const RESTORE: HangCase = {
  name: 'Restore on a tied Device',
  async setUp(world) {
    const { a, b, backup } = await withOlderBackup(world);
    const downloaded = vi.fn();
    const result = hookOn(b, () => useBackupRestore());
    const input = {
      rawText: JSON.stringify(backup),
      safetyBackup: true,
      downloadSafetyBackup: downloaded,
    };
    const press = () =>
      result.current.restoreBackup.mutateAsync(input).then(() => 'restored', thrown);
    return { a, b, press, downloaded };
  },
  givenUp: (answer) => {
    expect(answer).toBeInstanceOf(SavingRestoreError);
  },
  uploads: true,
  async done(world, pair, answer, old) {
    expect(answer).toBe('restored');
    await both(world, pair, { old: 1200 });
    expect(epochMarker(world.drive)).toMatchObject([{ epoch: 4 }]);
    const money = { later: 4500, old: 1200, three: 975 };
    expect(newCopies(world, old)).toEqual([
      { reason: 'restore', money },
      { reason: 'take-over', money },
    ]);
  },
};

const CLEAR: HangCase = {
  name: 'Clear This Device',
  async setUp(world) {
    const { a, b } = await changesWaiting(world);
    const result = hookOn(b, () => useClearDevice());
    const press = () => result.current.mutateAsync().then(() => 'cleared', thrown);
    return { a, b, press, downloaded: vi.fn() };
  },
  givenUp: (answer) => {
    expect(answer).toBeInstanceOf(SavingClearError);
  },
  uploads: true,
  // Changes wait again, so that §10 asks for a Safety Backup.
  async before2({ b }) {
    b.net.setOffline(true);
    await b.save('entry:one', [paid('one')]);
    await b.quiet();
    b.net.setOffline(false);
  },
  async done(world, { a, b }, answer, old) {
    expect(answer).toBe('cleared');
    expect(await amountsOf(b)).toEqual({});
    expect(b.status().tie).toBeNull();
    expect(b.login.count('signOut')).toBe(1);
    const money = { mine: 725, old: 1200, three: 975 };
    expect(newCopies(world, old)).toEqual([{ reason: 'clear', money: { ...money, one: 100 } }]);
    expect(await amountsOf(a)).toEqual(money);
    expect(await filed(world, a)).toEqual(money);
  },
};

const answered = (name: 'combine' | 'replace') => async (world: World) => {
  const { a, b } = await joinChoiceAfterRestore(world);
  expect(noticeKinds(b)).toEqual(['join-choice']);
  return { a, b, press: () => b.database.sync[name](), downloaded: vi.fn() };
};

const COMBINE: HangCase = {
  name: 'Combine',
  setUp: answered('combine'),
  givenUp: saving,
  uploads: false,
  async done(world, pair, answer, old) {
    expect(answer).toEqual({ kind: 'done' });
    await both(world, pair, { rent: 1100, tea: 1200, three: 975 });
    expect(newCopies(world, old)).toEqual([]);
    expect(noticeKinds(pair.b)).toEqual([]);
  },
};

const REPLACE: HangCase = {
  name: 'Replace',
  setUp: answered('replace'),
  givenUp: saving,
  uploads: false,
  async done(world, pair, answer, old) {
    expect(answer).toEqual({ kind: 'done' });
    await both(world, pair, { rent: 1100 });
    expect(newCopies(world, old)).toEqual([
      { reason: 'replace', money: { tea: 1200, three: 975 } },
    ]);
    // It may tell of its Safety Backup; the question is gone.
    expect(noticeKinds(pair.b)).not.toContain('join-choice');
  },
};

const START_AGAIN: HangCase = {
  name: 'Start Again',
  async setUp(world) {
    const { a, b } = await withOlderBackup(world);
    await removeDevice(world, b);
    await b.check();
    expect(noticeKinds(b)).toEqual(['removed']);
    return { a, b, press: () => b.database.sync.startAgain(), downloaded: vi.fn() };
  },
  givenUp: saving,
  uploads: false,
  async done(world, pair, answer, old) {
    expect(answer).toEqual({ kind: 'done' });
    await both(world, pair, { later: 4500, old: 1200, three: 975 });
    expect(newCopies(world, old)).toEqual([]);
    expect(noticeKinds(pair.b)).toEqual([]);
    const names = world.drive.files().map((file) => file.name);
    expect(names.filter((name) => name.startsWith('v1-removed-'))).toEqual([]);
  },
};

const ERASE: HangCase = {
  name: 'Erase All Data',
  async setUp(world) {
    startAtEpoch(world.drive, 3);
    const a = await world.device({ seed: [paid('old')] });
    const b = await world.device();
    const result = hookOn(b, () => useEraseAllData());
    const press = () => result.current.mutateAsync();
    return { a, b, press, downloaded: vi.fn() };
  },
  givenUp: saving,
  uploads: true,
  async done(world, { a, b }, answer) {
    expect(answer).toEqual({ kind: 'done' });
    expect(await amountsOf(b)).toEqual({});
    expect(b.status()).toMatchObject({ job: null, tie: null });
    expect(b.login.count('signOut')).toBe(1);
    erasedDrive(world, 4);
    expect(safetyFiles(world.drive)).toEqual([]);
    // The other Device is told and keeps what it holds, the late save with it.
    expect(noticeKinds(a)).toEqual(['erased']);
    expect(await amountsOf(a)).toEqual({ old: 1200, three: 975 });
    expect(deviceFiles(world.drive).map((file) => file.name)).not.toContain(await ownFileName(a));
  },
};

export const HANG_CASES = [RESTORE, CLEAR, COMBINE, REPLACE, START_AGAIN, ERASE];
