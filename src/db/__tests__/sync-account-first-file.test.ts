// @vitest-environment node
/**
 * SRS 02 and build plan §6, §8: data of account A never goes to the Drive of account B. The whole
 * Device with the real Drive client; the token runs out before the first Device file is made.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OTHER_PERSON, PERSON } from './helpers/sync-devices';
import {
  amountsIn,
  createWireDevice,
  isList,
  namesIn,
  renewAfter,
  stateOf,
  TOKEN_A,
  TOKEN_A2,
  TOKEN_B,
} from './helpers/sync-wire';

afterEach(() => vi.useRealTimers());

describe('the first Device file, and the token runs out just before it', () => {
  it('§8: a renewal that answers for B sends nothing with its token and writes nothing', async () => {
    const { wire, device } = await createWireDevice();
    const held = renewAfter(wire, device, isList, OTHER_PERSON, TOKEN_B);
    await device.connect();

    expect(device.login.count('refresh')).toBe((held.refreshes ?? NaN) + 1);
    expect(wire.sent.map((one) => [one.method, one.token])).toEqual([['GET', TOKEN_A]]);
    expect(namesIn(wire.drives.b)).toEqual([]);
    expect(namesIn(wire.drives.a)).toEqual([]);
    expect(await stateOf(device)).toEqual(held.state);
    device.close();
  });

  it('§8 guard: a renewal that answers for A goes on, and A holds the data whole', async () => {
    const { wire, device } = await createWireDevice();
    const held = renewAfter(wire, device, isList, PERSON, TOKEN_A2);
    await device.connect();

    expect(device.login.count('refresh')).toBe((held.refreshes ?? NaN) + 1);
    expect(wire.sent.slice(0, 2).map((one) => [one.method, one.token])).toEqual([
      ['GET', TOKEN_A],
      ['POST', TOKEN_A2],
    ]);
    expect(wire.sent[1]?.body).toContain('v1-device-');
    expect(amountsIn(wire.drives.a, 'v1-device-')).toEqual([{ old: 1100 }]);
    expect(namesIn(wire.drives.b)).toEqual([]);
    expect(device.status().activity).toBe('up-to-date');
    device.close();
  });
});
