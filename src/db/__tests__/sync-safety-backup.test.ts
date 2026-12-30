/** Plan §10: what a Safety Backup carries, and "Download Safety Backup". */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setDevicePreferenceStatement } from '../repositories/device-preferences-repository';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { entryStatement } from './helpers/sync-data';
import { createWorld, type Device, type World } from './helpers/sync-devices';
import { amountsOf, copiesSince, copyIds, REPLACING, TAKING_OVER } from './helpers/sync-actions';
import { backupOf, removedElsewhere, restoreOn } from './helpers/sync-scenarios';

const world = createWorld();
// A quarter past eleven at night here, already the next day in UTC: the day is this Device's.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 2, 14, 23, 15));
});
afterEach(() => {
  world.end();
  vi.useRealTimers();
});

interface Case {
  reason: string;
  /** The Device that is about to lose data, ready for the action. */
  setUp: (world: World) => Promise<Device>;
  act: (device: Device) => Promise<unknown>;
  /** What it holds before the action: Entry id to cents. */
  held: Record<string, number>;
}

const CASES: Case[] = [
  {
    reason: 'replace',
    setUp: async (w) => (await REPLACING.setUp(w)).b,
    act: (device) => REPLACING.act(device),
    held: { tea: 1200 },
  },
  {
    reason: 'take-over',
    setUp: async (w) => (await TAKING_OVER.setUp(w)).b,
    act: (device) => TAKING_OVER.act(device),
    held: { later: 1200, mine: 1300, old: 1100 },
  },
  {
    reason: 'brake',
    setUp: async (w) => {
      const { b } = await removedElsewhere(w, 6, 5);
      await b.check();
      return b;
    },
    act: (device) => device.database.sync.applyDeletions(),
    held: { e001: 1001, e002: 1002, e003: 1003, e004: 1004, e005: 1005, e006: 1006 },
  },
  {
    reason: 'restore',
    setUp: async (w) => {
      const device = await w.device({ seed: [entryStatement('old', 1000)] });
      await device.save('entry:clean', [{ sql: 'DELETE FROM entries' }]);
      await device.save('entry:rent', [entryStatement('rent', 1000, { amount: 1100 as never })]);
      await device.quiet();
      return device;
    },
    act: async (device) => restoreOn(device, await backupOf(device)),
    held: { rent: 1100 },
  },
];

describe.each(CASES)('§10 the Safety Backup of reason $reason', ({ reason, setUp, act, held }) => {
  it('names the Device, its day and the reason, and today’s Restore reads it', async () => {
    const device = await setUp(world);
    await device.save('preference:name', [
      setDevicePreferenceStatement('syncDeviceName', 'Study laptop'),
    ]);
    const old = copyIds(world);

    await act(device);
    await device.quiet();

    const made = copiesSince(world, old);
    expect(made.map((file) => file.properties)).toEqual([
      expect.objectContaining({ deviceName: 'Study laptop', localDate: '2026-03-14', reason }),
    ]);

    const download = await device.database.sync.downloadSafetyBackup(made[0]?.id ?? '');
    if (download.kind !== 'done') throw new Error(`no download: ${download.kind}`);
    expect(download.filename).toBe('exospine-safety-backup-2026-03-14.json');

    const fresh = await world.device({ firstRun: false, connect: false });
    const read = await restoreBackupSnapshot(fresh.database, { rawText: download.text });
    expect(read).toMatchObject({ ok: true });
    expect(await amountsOf(fresh)).toEqual(held);
  });
});
