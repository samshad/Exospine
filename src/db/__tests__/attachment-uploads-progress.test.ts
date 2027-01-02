// @vitest-environment node
/** Plan §5: how far a file has gone, and how a screen hears of it. */
import { afterEach, expect, it, vi } from 'vitest';

import { createWorld } from './helpers/sync-devices';
import { storeOf, uploadDevice } from './helpers/sync-uploads';
import { addHeld, aWhile, untilStates, uploadNamed } from './helpers/sync-uploads-sending';

const world = createWorld();
afterEach(() => {
  world.end();
});

async function sendingOne() {
  const { device, drive } = await uploadDevice(world);
  const release = drive.hold('upload');
  addHeld(device, 'a.png');
  await vi.waitFor(() => {
    expect(drive.calls).toContain('upload');
  });
  return { device, drive, release };
}

it('`sent` follows what Drive has received and ends at the size', async () => {
  const { device, drive, release } = await sendingOne();
  expect(uploadNamed(device, 'a.png')).toMatchObject({ sent: 0, size: 8 });

  for (const received of [3, 6]) {
    drive.reportProgress(received);
    await vi.waitFor(() => {
      expect(uploadNamed(device, 'a.png').sent).toBe(received);
    });
    expect(uploadNamed(device, 'a.png').state).toEqual({ kind: 'sending' });
  }

  release();
  await untilStates(device, { 'a.png': 'done' });
  expect(uploadNamed(device, 'a.png')).toMatchObject({ sent: 8, size: 8 });
});

it('gives the same list until something changes, and tells a subscriber of a change', async () => {
  const { device, drive, release } = await sendingOne();
  const store = storeOf(device);
  const heard = vi.fn();
  const stopListening = store.subscribe(heard);
  const before = store.getUploads();

  await aWhile();
  expect(store.getUploads()).toBe(before);
  expect(heard).not.toHaveBeenCalled();

  drive.reportProgress(4);
  await vi.waitFor(() => {
    expect(heard).toHaveBeenCalled();
  });
  const after = store.getUploads();
  expect(after).not.toBe(before);
  expect(after.map((upload) => upload.sent)).toEqual([4]);
  expect(before.map((upload) => upload.sent)).toEqual([0]);
  expect(store.getUploads()).toBe(after);

  stopListening();
  const calls = heard.mock.calls.length;
  release();
  await untilStates(device, { 'a.png': 'done' });
  expect(heard).toHaveBeenCalledTimes(calls);
});
