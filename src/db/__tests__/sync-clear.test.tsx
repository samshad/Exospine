/** Plan §10: Clear This Device on a tied Device. */
import { afterEach, describe, expect, it } from 'vitest';

import { ClearSafetyBackupError } from '../hooks/use-clear-device';
import { getDevicePreference } from '../repositories/device-preferences-repository';
import { changesWaiting, CLEAR, clearHere } from './helpers/sync-clear';
import { deviceFiles, entryIds, ownFileName } from './helpers/sync-data';
import { copiesFor, heldMoney, literal, paid } from './helpers/sync-replace-checks';
import { createWorld, type Device } from './helpers/sync-devices';
import { safetyFiles } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

const tieOf = (device: Device) => getDevicePreference(device.database.client, 'syncTie');
const fileNamed = async (device: Device) => {
  const name = await ownFileName(device);
  return world.drive.files().find((file) => file.name === name);
};

describe('§10 Clear This Device, tied', () => {
  it('with nothing waiting makes no request to Drive', async () => {
    const a = await world.device({ seed: [paid('old')] });
    const sent = a.net.sent.length;
    const calls = world.drive.calls.length;

    await clearHere(a);

    expect(a.net.sent.length).toBe(sent);
    expect(world.drive.calls.length).toBe(calls);
    expect(await entryIds(a)).toEqual([]);
    expect(await tieOf(a)).toBeNull();
    expect(a.login.count('signOut')).toBe(1);
  });

  it('with changes waiting: Safety Backup, clear, sign-out; other files untouched', async () => {
    const { a, b } = await changesWaiting(world);
    const others = await fileNamed(a);
    const own = await fileNamed(b);

    await clearHere(b);

    expect(copiesFor(world.drive, 'clear')).toEqual([literal(['mine', 'old'])]);
    expect(deviceFiles(world.drive)).toHaveLength(2);
    expect(await entryIds(b)).toEqual([]);
    expect(await tieOf(b)).toBeNull();
    expect(b.login.count('signOut')).toBe(1);
    expect(await fileNamed(a)).toEqual(others);
    expect(world.drive.files()).toContainEqual(own);
  });

  // Known limit, accepted (Boss Man): a Clear cut off after its first write and before the
  // sign-out leaves the Device empty but signed in. Nothing is lost, and a second Clear ends it.
  it('cut off before the sign-out: joins again at the next start, a second Clear ends it', async () => {
    const { a, b } = await changesWaiting(world);
    b.disk.cutAtWrite({ done: true });
    void clearHere(b);
    await b.quiet();
    expect(b.dead).toBe(true);

    await b.restart({ connect: false });
    expect(await heldMoney(b)).toEqual([]);
    await b.connect();
    await world.settle();
    expect(await heldMoney(b)).toEqual(literal(['old']));
    expect(b.status().tie).toEqual({ email: 'person@example.com' });
    expect(b.login.count('signOut')).toBe(0);
    // `mine` never left this Device but in the Safety Backup.
    expect(copiesFor(world.drive, 'clear')).toEqual([literal(['mine', 'old'])]);

    await clearHere(b);
    await world.settle();
    await CLEAR.end?.(world, { a, b });
  });

  it('never uploaded and Drive is full: keeps the data until the person decides', async () => {
    const b = await world.device({ seed: [paid('mine')], connect: false });
    world.drive.failNext('create', 'full');
    await b.connect();
    expect(b.status().trouble).toBe('full');

    world.drive.failNext('create', 'full');
    await expect(clearHere(b)).rejects.toThrow(ClearSafetyBackupError);
    expect(await heldMoney(b)).toEqual(literal(['mine']));
    expect(await tieOf(b)).not.toBeNull();
    expect(b.login.count('signOut')).toBe(0);

    const sent = b.net.sent.length;
    await clearHere(b, { withoutSafetyBackup: true });
    expect(b.net.sent.slice(sent).filter((one) => one.op === 'create')).toEqual([]);
    expect(await entryIds(b)).toEqual([]);
    expect(safetyFiles(world.drive)).toEqual([]);
  });

  it('with an open Erase job drops the job, and the files stay in Drive', async () => {
    const a = await world.device({ seed: [paid('old')] });
    const b = await world.device();
    // The marker cannot be written, so the Erase stays open.
    world.drive.failNext('create', 'failed');
    expect(await b.database.sync.eraseAll()).toEqual({ kind: 'waiting' });
    await b.quiet();
    const files = JSON.stringify(world.drive.files());

    await clearHere(b);
    expect(await entryIds(b)).toEqual([]);
    expect(JSON.stringify(world.drive.files())).toBe(files);

    await b.restart();
    await b.check();
    expect(b.status().job).toBeNull();
    // Nothing was erased: the other Device's file is as it was, and there is no marker.
    expect(await fileNamed(a)).toBeDefined();
    expect(world.drive.files().map((file) => file.name)).not.toContain('v1-epoch.json');
  });
});
