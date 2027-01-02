/** Plan §5: `useAttachmentUploads`, the list a screen shows follows each upload by itself. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useAttachmentUploads } from '@/db';
import { wrapperFor } from '@/db/testing';

import { createWorld, type Device } from './helpers/sync-devices';
import { picked, storeOf, uploadDevice } from './helpers/sync-uploads';

const world = createWorld();
afterEach(() => {
  world.end();
});

const open = (device: Device) =>
  renderHook(() => useAttachmentUploads(), {
    wrapper: wrapperFor(device.database, device.queryClient),
  });

const shown = (hook: ReturnType<typeof open>) =>
  hook.result.current.uploads.map(({ name, sent, state }) => ({ name, sent, state }));

const shows = (hook: ReturnType<typeof open>, wanted: ReturnType<typeof shown>) =>
  waitFor(() => {
    expect(shown(hook)).toEqual(wanted);
  });

/** Picks the file through the hook and keeps it, as an open editor does. */
function pick(device: Device, hook: ReturnType<typeof open>, name: string) {
  act(() => {
    const ids = hook.result.current.add([picked(name)]).map((upload) => upload.id);
    storeOf(device).hold(ids);
  });
}

describe('the list of uploads', () => {
  it('follows a file from the pick over its progress to done', async () => {
    const { device, drive } = await uploadDevice(world);
    const release = drive.hold('upload');
    const hook = open(device);
    expect(shown(hook)).toEqual([]);

    pick(device, hook, 'a.png');
    await waitFor(() => {
      expect(drive.calls).toContain('upload');
    });
    await shows(hook, [{ name: 'a.png', sent: 0, state: { kind: 'sending' } }]);

    act(() => {
      drive.reportProgress(4);
    });
    await shows(hook, [{ name: 'a.png', sent: 4, state: { kind: 'sending' } }]);

    release();
    await shows(hook, [{ name: 'a.png', sent: 8, state: { kind: 'done' } }]);
  });

  it('shows a file that Drive refuses as failed', async () => {
    const { device, drive } = await uploadDevice(world);
    drive.failNext('upload', 'full');
    const hook = open(device);

    pick(device, hook, 'a.png');

    await shows(hook, [{ name: 'a.png', sent: 0, state: { kind: 'failed', fault: 'full' } }]);
  });
});
