// @vitest-environment node
/**
 * SRS 02 and build plan §6, §8: data of account A never goes to the Drive of account B. The whole
 * Device with the real Drive client; the account changes after a request of A's has been answered.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { addEntry } from './helpers/sync-data';
import { OTHER_PERSON, PERSON } from './helpers/sync-devices';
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
    expect((await stateOf(device)).rows).toEqual(before.rows);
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
