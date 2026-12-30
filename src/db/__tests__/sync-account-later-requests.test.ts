// @vitest-environment node
/**
 * SRS 02 and build plan §6, §8: data of account A never goes to the Drive of account B. The whole
 * Device with the real Drive client; the account changes after a request of A's has been answered.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getDevicePreference } from '../repositories/device-preferences-repository';
import { addEntry, entries, entryStatement, uploaded } from './helpers/sync-data';
import { createDevice, type Device, OTHER_PERSON, PERSON } from './helpers/sync-devices';
import { noticeKinds } from './helpers/sync-scenarios';
import {
  amountsIn,
  answerFor,
  createWireDevice,
  namesIn,
  stateOf,
  TOKEN_A,
  TOKEN_A2,
  TOKEN_B,
} from './helpers/sync-wire';

afterEach(() => vi.useRealTimers());

/** A tied Device whose $11.00 is in A's Drive; the token it holds is now one Google refuses. */
async function refusedDevice() {
  const { wire, device } = await createWireDevice();
  await device.connect();
  wire.refused.add(TOKEN_A);
  return { wire, device, from: wire.sent.length, files: wire.drives.a.files() };
}

describe('Google refuses A’s token with a 401', () => {
  it('§6, §8: a renewal that answers for B: one request left, with A’s token', async () => {
    const { wire, device, from, files } = await refusedDevice();
    const before = await stateOf(device);
    const refreshes = device.login.count('refresh');
    answerFor(device, OTHER_PERSON, TOKEN_B);
    await device.check();

    expect(device.login.count('refresh')).toBe(refreshes + 1);
    expect(wire.sent.slice(from).map((one) => [one.method, one.token])).toEqual([['GET', TOKEN_A]]);
    expect(namesIn(wire.drives.b)).toEqual([]);
    expect(wire.drives.a.files()).toEqual(files);
    expect(await stateOf(device)).toEqual(before);
    device.close();
  });

  it('§6 guard: a renewal that answers for A asks again, and A holds the data whole', async () => {
    const { wire, device, from } = await refusedDevice();
    answerFor(device, PERSON, TOKEN_A2);
    await addEntry(device, 'later', 1000, { amount: 1200 as never });
    await device.check();

    expect(wire.sent[from]?.token).toBe(TOKEN_A);
    expect(wire.sent.slice(from + 1).map((one) => one.token)).toContain(TOKEN_A2);
    expect(amountsIn(wire.drives.a, 'v1-device-')).toEqual([{ old: 1100, later: 1200 }]);
    expect(namesIn(wire.drives.b)).toEqual([]);
    expect(device.status().activity).toBe('up-to-date');
    device.close();
  });
});

const amounts = (rows: readonly { id: string; amount: number }[]) =>
  Object.fromEntries(rows.map((row) => [row.id, row.amount]));
const held = async (device: Device) => amounts(await entries(device));

describe('a Device never tied: its first listing is refused and the renewal answers for B', () => {
  it('SRS 02 §5.3 rule 15, plan §8, §10: B’s Drive holds data, so the person is asked', async () => {
    const { wire, device } = await createWireDevice();
    const other = await createDevice(wire.drives.b, {
      account: OTHER_PERSON,
      seed: [entryStatement('theirs', 1000, { amount: 1300 as never })],
    });
    other.close();
    const files = wire.drives.b.files();
    /** Only reads so far, with no content, and both Drives as before. */
    const untouched = () => {
      const reads = wire.sent.map(() => ['GET', '']);
      expect(wire.sent.map((one) => [one.method, one.body])).toEqual(reads);
      expect(wire.drives.b.files()).toEqual(files);
      expect(namesIn(wire.drives.a)).toEqual([]);
    };
    wire.refused.add(TOKEN_A);
    answerFor(device, OTHER_PERSON, TOKEN_B);
    await device.connect();
    expect(wire.sent[0]?.token).toBe(TOKEN_A);
    untouched();
    await device.check();

    expect(noticeKinds(device)).toEqual(['join-choice']);
    expect(wire.sent.map((one) => one.token)).toContain(TOKEN_B);
    untouched();
    expect(await held(device)).toEqual({ old: 1100 });
    expect(await getDevicePreference(device.database.client, 'syncTie')).toBeNull();

    expect(await device.database.sync.combine()).toEqual({ kind: 'done' });
    await device.quiet();
    expect(await held(device)).toEqual({ old: 1100, theirs: 1300 });
    const own = await uploaded(wire.drives.b, device);
    expect(amounts(own.entries)).toEqual({ old: 1100, theirs: 1300 });
    expect(namesIn(wire.drives.a)).toEqual([]);
    device.close();
  });
});
