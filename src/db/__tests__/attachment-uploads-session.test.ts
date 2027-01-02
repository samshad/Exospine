// @vitest-environment node
/** Facts "The account changes or the person signs out", and what does not break a file off. */
import { afterEach, describe, expect, it } from 'vitest';

import { FAKE_REFRESH_ANSWER } from '../testing/fake-login-port';
import { createWorld, type Device, OTHER_PERSON } from './helpers/sync-devices';
import { uploadDevice } from './helpers/sync-uploads';
import { addHeld, aWhile, gatedDrive, untilStates } from './helpers/sync-uploads-sending';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** Two files on their way and one that waits. */
async function underWay() {
  const gated = gatedDrive();
  const { device } = await uploadDevice(world, {}, gated.drive);
  addHeld(device, 'a.png', 'b.png', 'c.png');
  const standing = { 'a.png': 'sending', 'b.png': 'sending', 'c.png': 'waiting' };
  await untilStates(device, standing);
  await gated.untilStarted('a.png', 'b.png');
  return { ...gated, device, standing };
}

const renew = (device: Device) => device.database.session.getAccessToken({ fresh: true });

const LEAVING: { what: string; leave: (device: Device) => Promise<unknown> }[] = [
  { what: 'the person signs out', leave: (device) => device.database.session.signOut() },
  {
    what: 'the account changes',
    leave: (device) => {
      device.login.answerRefresh({
        status: 200,
        body: { ...FAKE_REFRESH_ANSWER, ...OTHER_PERSON },
      });
      return renew(device);
    },
  },
];

const STAYING: { what: string; kind: string; happen: (device: Device) => Promise<unknown> }[] = [
  {
    what: 'the sign-in expires',
    kind: 'expired',
    happen: (device) => {
      device.login.answerRefresh({ status: 401 });
      return renew(device);
    },
  },
  {
    what: 'the connection is lost',
    kind: 'offline',
    happen: (device) => {
      device.login.goOffline();
      device.login.answerRefresh('no-connection');
      return renew(device);
    },
  },
];

describe('while one file waits and two are being sent', () => {
  it.each(LEAVING)('all fail as signed-out when $what', async ({ leave }) => {
    const { device, drive, started, endAll } = await underWay();

    await leave(device);

    const failed = {
      'a.png': 'failed signed-out',
      'b.png': 'failed signed-out',
      'c.png': 'failed signed-out',
    };
    await untilStates(device, failed);
    // Whatever was still held now answers: nothing of it may arrive.
    endAll();
    await aWhile();
    await untilStates(device, failed);
    expect(drive.files()).toEqual([]);
    expect(started).toEqual(['a.png', 'b.png']);
  });

  it.each(STAYING)('nothing is broken off when $what', async ({ kind, happen }) => {
    const { device, drive, end, standing } = await underWay();

    await happen(device);
    expect(device.database.session.getState().kind).toBe(kind);
    await aWhile();
    await untilStates(device, standing);

    drive.failNext('upload', 'full');
    await end('b.png');
    await end('a.png');
    await aWhile();
    expect(
      drive
        .files()
        .map((file) => file.name)
        .sort(),
    ).toEqual(['a.png']);
  });
});
