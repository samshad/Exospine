// @vitest-environment node
/** Facts "Faults": why a file did not go up, and that nothing tries again by itself. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { FakeAttachmentDrive } from '../testing/fake-attachment-drive';
import { createWorld, type Device, tick } from './helpers/sync-devices';
import { storeOf, uploadDevice } from './helpers/sync-uploads';
import { addHeld, aWhile, untilStates, uploadNamed } from './helpers/sync-uploads-sending';

const world = createWorld();
afterEach(() => {
  vi.useRealTimers();
  world.end();
});

/** Sets the fault up and returns the way to end it. */
type Fault = (device: Device, drive: FakeAttachmentDrive) => () => void;

const once =
  (op: 'newFileId' | 'upload', fault: 'busy' | 'full' | 'gone' | 'failed'): Fault =>
  (_, drive) => {
    drive.failNext(op, fault);
    return () => undefined;
  };

const offline: Fault = (device, drive) => {
  drive.goOffline();
  return () => {
    drive.goOnline();
    device.login.goOnline();
  };
};

const cannotBeLoaded: Fault = (device) => {
  const real = device.database.attachmentDrive;
  if (!real) throw new Error('the Device has no way to Drive');
  device.database.attachmentDrive = () => Promise.reject(new Error('the chunk did not load'));
  return () => {
    device.database.attachmentDrive = real;
    device.login.goOnline();
  };
};

const CASES: { when: string; set: Fault; fault: string }[] = [
  { when: 'Drive is offline', set: offline, fault: 'offline' },
  { when: 'Drive cannot be loaded', set: cannotBeLoaded, fault: 'offline' },
  { when: 'Drive is busy', set: once('upload', 'busy'), fault: 'busy' },
  { when: 'Drive is full', set: once('upload', 'full'), fault: 'full' },
  { when: 'the place in Drive is gone', set: once('upload', 'gone'), fault: 'gone' },
  { when: 'the upload fails', set: once('upload', 'failed'), fault: 'failed' },
  { when: 'Drive gives no id: busy', set: once('newFileId', 'busy'), fault: 'busy' },
  { when: 'Drive gives no id: failed', set: once('newFileId', 'failed'), fault: 'failed' },
];

describe('a file that does not go up', () => {
  it.each(CASES)(
    'shows $fault when $when, and stays so until Try again',
    async ({ set, fault }) => {
      const { device, drive } = await uploadDevice(world);
      vi.useFakeTimers();
      const mend = set(device, drive);
      const [upload] = addHeld(device, 'a.png');

      await untilStates(device, { 'a.png': `failed ${fault}` });
      expect(drive.files()).toEqual([]);
      mend();
      const asked = [...drive.calls];

      // Past a minute of the app's own timers, with the way to Drive open again.
      await vi.advanceTimersByTimeAsync(61_000);
      await tick(100);
      await untilStates(device, { 'a.png': `failed ${fault}` });
      expect(drive.calls).toEqual(asked);
      expect(drive.files()).toEqual([]);

      storeOf(device).retry(upload?.id ?? '');
      await untilStates(device, { 'a.png': 'done' });
      expect(drive.files().map(({ name, rowId }) => ({ name, rowId }))).toEqual([
        { name: 'a.png', rowId: upload?.id },
      ]);
    },
  );

  it('shows signed-out when nobody is signed in, and asks nothing of Drive', async () => {
    const { device, drive } = await uploadDevice(world);
    await device.database.session.signOut();
    await device.quiet();
    const [upload] = addHeld(device, 'a.png');

    await untilStates(device, { 'a.png': 'failed signed-out' });
    storeOf(device).retry(upload?.id ?? '');
    await aWhile();

    await untilStates(device, { 'a.png': 'failed signed-out' });
    expect(uploadNamed(device, 'a.png').sent).toBe(0);
    expect(drive.calls).not.toContain('upload');
    expect(drive.files()).toEqual([]);
  });
});
