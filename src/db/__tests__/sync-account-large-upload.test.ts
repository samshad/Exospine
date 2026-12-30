// @vitest-environment node
/**
 * SRS 02 and build plan §6, §8: a large upload (over 5 MB, resumable) opened as A. The account
 * changes before the content is sent: it is not sent. The whole Device with the real Drive client.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OTHER_PERSON, PERSON } from './helpers/sync-devices';
import {
  amountsIn,
  createWireDevice,
  namesIn,
  renewAfter,
  type Sent,
  stateOf,
  TOKEN_A,
  TOKEN_A2,
  TOKEN_B,
} from './helpers/sync-wire';

afterEach(() => vi.useRealTimers());

const NOTE = 'x'.repeat(5 * 1024 * 1024 + 16);

const opens = (request: Sent) => request.url.includes('uploadType=resumable');
const line = (request: Sent) => [request.method, request.token];

describe('the token runs out after a resumable upload was opened', () => {
  it('§8: a renewal that answers for B: the content is not sent', async () => {
    const { wire, device } = await createWireDevice(NOTE);
    const held = renewAfter(wire, device, opens, OTHER_PERSON, TOKEN_B);
    await device.connect();

    expect(device.login.count('refresh')).toBe((held.refreshes ?? NaN) + 1);
    expect(wire.sent.map(line)).toEqual([
      ['GET', TOKEN_A],
      ['POST', TOKEN_A],
    ]);
    expect(namesIn(wire.drives.b)).toEqual([]);
    expect(namesIn(wire.drives.a)).toEqual([]);
    expect(await stateOf(device)).toEqual(held.state);
    device.close();
  });

  it('§6 guard: a renewal that answers for A sends the content, and A holds it whole', async () => {
    const { wire, device } = await createWireDevice(NOTE);
    renewAfter(wire, device, opens, PERSON, TOKEN_A2);
    await device.connect();

    expect(wire.sent[1] && opens(wire.sent[1])).toBe(true);
    expect(wire.sent[2]?.method).toBe('PUT');
    expect([TOKEN_A, TOKEN_A2]).toContain(wire.sent[2]?.token);
    expect(wire.sent[2]?.body).toContain(NOTE);
    expect(amountsIn(wire.drives.a, 'v1-device-')).toEqual([{ old: 1100 }]);
    expect(namesIn(wire.drives.b)).toEqual([]);
    expect(device.status().activity).toBe('up-to-date');
    device.close();
  });
});
