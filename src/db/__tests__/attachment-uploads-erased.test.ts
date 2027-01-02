// @vitest-environment node
/** Facts "Notice `erased`": Erase All Data pressed on another Device. */
import { afterEach, expect, it } from 'vitest';

import { createWorld } from './helpers/sync-devices';
import { storeOf, uploadDevice } from './helpers/sync-uploads';
import {
  addHeld,
  aWhile,
  gatedDrive,
  stateByName,
  untilStates,
  uploadNamed,
} from './helpers/sync-uploads-sending';
import { noticeKinds } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** On `b`: one file done, two being sent, one waiting. Then `a` erases all and `b` looks. */
async function erasedWhileSending() {
  const a = await world.device();
  const gated = gatedDrive();
  const { device: b } = await uploadDevice(world, {}, gated.drive);
  addHeld(b, 'done.png', 'x.png', 'y.png', 'z.png');
  await gated.end('done.png');
  await untilStates(b, {
    'done.png': 'done',
    'x.png': 'sending',
    'y.png': 'sending',
    'z.png': 'waiting',
  });
  await gated.untilStarted('done.png', 'x.png', 'y.png');

  expect(await a.database.sync.eraseAll()).toEqual({ kind: 'done' });
  await a.quiet();
  await b.check();
  expect(noticeKinds(b)).toEqual(['erased']);
  return { ...gated, b };
}

const failed = expect.stringMatching(/^failed /) as string;

it('what waits or is being sent ends failed, and what is done stays done', async () => {
  const { b, drive, endAll } = await erasedWhileSending();

  const ended = { 'done.png': 'done', 'x.png': failed, 'y.png': failed, 'z.png': failed };
  expect(stateByName(b)).toEqual(ended);
  endAll();
  await aWhile();
  expect(stateByName(b)).toEqual(ended);
  expect(drive.files().map((file) => file.name)).toEqual(['done.png']);
  expect(drive.trashedFiles()).toEqual([]);
});

it('no new file and no Try again starts while the notice stands; a new file does after Start Again', async () => {
  const { b, drive, started, endAll, end } = await erasedWhileSending();
  endAll();

  addHeld(b, 'while.png');
  storeOf(b).retry(uploadNamed(b, 'x.png').id);
  await aWhile();
  expect(started).not.toContain('while.png');
  expect(started).toEqual(['done.png', 'x.png', 'y.png']);
  expect(['waiting', expect.stringMatching(/^failed /)]).toContainEqual(
    stateByName(b)['while.png'],
  );

  await b.database.sync.startAgain();
  await b.quiet();
  expect(noticeKinds(b)).toEqual([]);
  addHeld(b, 'after.png');
  await end('after.png');
  await aWhile();

  expect(stateByName(b)['after.png']).toBe('done');
  expect(drive.files().map((file) => file.name)).toContain('after.png');
});
