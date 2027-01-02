// @vitest-environment node
/** Money first: sending files stores nothing and changes nothing that waits for Drive. */
import { afterEach, expect, it } from 'vitest';

import type { MinorUnits } from '@/domain';

import { entriesOn } from './helpers/sync-attachments';
import { addEntry, entryStatement } from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';
import { storeOf, uploadDevice } from './helpers/sync-uploads';
import { addHeld, aWhile, gatedDrive, untilStates } from './helpers/sync-uploads-sending';

const world = createWorld();
afterEach(() => {
  world.end();
});

const cents = (amount: number) => ({ amount: amount as MinorUnits });

const moneyOn = async (device: Device) => ({
  rows: await entriesOn(device),
  waiting: device.status().waiting,
});

it('leaves the Entries and the changes that wait as they were: send, fail, retry, sign out', async () => {
  const gated = gatedDrive();
  const { drive, end } = gated;
  const { device } = await uploadDevice(
    world,
    { seed: [entryStatement('rent', 1000, cents(110000))] },
    drive,
  );
  device.net.setOffline(true);
  await addEntry(device, 'tea', 2000, cents(425));
  await device.quiet();
  const before = await moneyOn(device);
  expect(before.rows.map((row) => [row.id, row.amount])).toEqual([
    ['rent', 110000],
    ['tea', 425],
  ]);
  expect(before.waiting).toBe(1);

  const [a] = addHeld(device, 'a.png', 'b.png', 'c.png', 'd.png');
  drive.failNext('upload', 'full');
  await end('a.png');
  await end('b.png');
  await untilStates(device, {
    'a.png': 'failed full',
    'b.png': 'done',
    'c.png': 'sending',
    'd.png': 'sending',
  });
  storeOf(device).retry(a?.id ?? '');
  await end('c.png');
  await untilStates(device, {
    'a.png': 'sending',
    'b.png': 'done',
    'c.png': 'done',
    'd.png': 'sending',
  });
  await gated.untilStarted('a.png', 'b.png', 'c.png', 'd.png', 'a.png');
  await device.database.session.signOut();
  await untilStates(device, {
    'a.png': 'failed signed-out',
    'b.png': 'done',
    'c.png': 'done',
    'd.png': 'failed signed-out',
  });
  gated.endAll();
  await aWhile();
  await device.quiet();

  expect(await moneyOn(device)).toEqual(before);
});
