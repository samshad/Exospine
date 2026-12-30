// @vitest-environment node
/**
 * SRS 02 and build plan §6, §8, §10: data of account A never goes to the Drive of account B. The
 * token runs out just before a Safety Backup, and just before the erase marker, is made.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createFakeDrive } from '../testing/fake-drive';
import { addEntry, entryIds, entryStatement } from './helpers/sync-data';
import { createDevice, OTHER_PERSON, PERSON } from './helpers/sync-devices';
import { backupOf, epochMarker } from './helpers/sync-scenarios';
import {
  amountsIn,
  createWire,
  fakeClock,
  isList,
  namesIn,
  renewAfter,
  stateOf,
  TOKEN_A,
  TOKEN_A2,
  TOKEN_B,
  type Sent,
} from './helpers/sync-wire';

afterEach(() => vi.useRealTimers());

/** Matches the `nth` list answered from now on. */
function nthList(nth: number) {
  let seen = 0;
  return (request: Sent) => isList(request) && ++seen === nth;
}

/** A tied Device with $11.00, a Backup of that, and $12.00 added since. All of it is in Drive. */
async function syncedDevice() {
  fakeClock();
  const wire = createWire();
  const device = await createDevice(createFakeDrive(), {
    wire,
    seed: [entryStatement('old', 1000, { amount: 1100 as never })],
  });
  const backup = await backupOf(device);
  await addEntry(device, 'later', 1000, { amount: 1200 as never });
  await device.quiet();
  return {
    wire,
    device,
    backup,
    from: wire.sent.length,
    files: wire.drives.a.files(),
  };
}

const post = (request: Sent | undefined) => [request?.method, request?.token];

describe('a Safety Backup, and the token runs out just before it', () => {
  // A Restore lists once, then makes the Safety Backup.
  const before = () => nthList(1);

  it('§8: a renewal that answers for B sends nothing with its token and writes nothing', async () => {
    const { wire, device, backup, from, files } = await syncedDevice();
    const held = renewAfter(wire, device, before(), OTHER_PERSON, TOKEN_B);
    const result = await device.database.sync.restore(backup, 0);
    await device.quiet();

    expect(device.login.count('refresh')).toBe((held.refreshes ?? NaN) + 1);
    expect(result?.ok).toBe(false);
    expect(wire.sent.slice(from).map(post)).toEqual([['GET', TOKEN_A]]);
    expect(namesIn(wire.drives.b)).toEqual([]);
    expect(wire.drives.a.files()).toEqual(files);
    expect(await stateOf(device)).toEqual(held.state);
    expect(await entryIds(device)).toEqual(['later', 'old']);
    device.close();
  });

  it('§10 guard: a renewal that answers for A makes it, whole, in A', async () => {
    const { wire, device, backup, from } = await syncedDevice();
    renewAfter(wire, device, before(), PERSON, TOKEN_A2);
    const result = await device.database.sync.restore(backup, 0);
    await device.quiet();

    expect(result?.ok).toBe(true);
    const [first, second] = wire.sent.slice(from);
    expect([post(first), post(second)]).toEqual([
      ['GET', TOKEN_A],
      ['POST', TOKEN_A2],
    ]);
    expect(second?.body).toContain('v1-backup-safety-');
    expect(amountsIn(wire.drives.a, 'v1-backup-safety-')).toEqual([{ old: 1100, later: 1200 }]);
    expect(await entryIds(device)).toEqual(['old']);
    expect(namesIn(wire.drives.b)).toEqual([]);
    device.close();
  });
});

describe('the erase marker, and the token runs out just before it', () => {
  // Erase All Data lists three times, then makes `v1-epoch.json`.
  const before = () => nthList(3);

  it('§8: a renewal that answers for B sends nothing with its token and writes nothing', async () => {
    const { wire, device, from, files } = await syncedDevice();
    const held = renewAfter(wire, device, before(), OTHER_PERSON, TOKEN_B);
    const result = await device.database.sync.eraseAll();
    await device.quiet();

    expect(device.login.count('refresh')).toBe((held.refreshes ?? NaN) + 1);
    expect(result.kind).not.toBe('done');
    expect(wire.sent.slice(from).map(post)).toEqual([
      ['GET', TOKEN_A],
      ['GET', TOKEN_A],
      ['GET', TOKEN_A],
    ]);
    expect(namesIn(wire.drives.b)).toEqual([]);
    expect(wire.drives.a.files()).toEqual(files);
    expect(await stateOf(device)).toEqual(held.state);
    expect(await entryIds(device)).toEqual(['later', 'old']);
    device.close();
  });

  it('§10 guard: a renewal that answers for A makes it in A and finishes the erase', async () => {
    const { wire, device, from } = await syncedDevice();
    renewAfter(wire, device, before(), PERSON, TOKEN_A2);
    const result = await device.database.sync.eraseAll();
    await device.quiet();

    expect(result).toEqual({ kind: 'done' });
    const marker = wire.sent[from + 3];
    expect(post(marker)).toEqual(['POST', TOKEN_A2]);
    expect(marker?.body).toContain('v1-epoch.json');
    expect(epochMarker(wire.drives.a)).toHaveLength(1);
    expect(namesIn(wire.drives.a)).toEqual(['v1-epoch.json']);
    expect(await entryIds(device)).toEqual([]);
    expect(namesIn(wire.drives.b)).toEqual([]);
    device.close();
  });
});
