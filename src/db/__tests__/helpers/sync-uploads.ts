/** A Device whose picked files go to a fake Drive for Attachments, and short ways to ask about them. */
import { type PickedFile, uploadsOf } from '../../sync/attachment-uploads';
import {
  createFakeAttachmentDrive,
  type FakeAttachmentDrive,
} from '../../testing/fake-attachment-drive';
import { type Device, type DeviceOptions, tick, type World } from './sync-devices';

/** `drive` is the fake for Attachments; `world.drive` stays the one for Sync. */
export async function uploadDevice(
  world: World,
  options: DeviceOptions = {},
  drive: FakeAttachmentDrive = createFakeAttachmentDrive(),
) {
  const device = await world.device({ ...options, attachmentDrive: drive });
  return { device, drive };
}

/** Asked anew each time: after `device.restart()` the Device has another store. */
export const storeOf = (device: Device) => uploadsOf(device.database);

export const picked = (name: string, size = 8): PickedFile => ({
  name,
  mediaType: 'image/png',
  blob: new Blob(['x'.repeat(size)], { type: 'image/png' }),
});

/** What the list shows, in its order: "a.png done", "b.png failed offline". */
export const listed = (device: Device) =>
  storeOf(device)
    .getUploads()
    .map(({ name, state }) =>
      state.kind === 'failed' ? `${name} failed ${state.fault}` : `${name} ${state.kind}`,
    );

/**
 * Waits in real time, also under fake timers. It throws with everything the list showed.
 * An upload that nobody holds is discarded after 2 s: `hold` it in a test that takes longer.
 */
export async function untilListed(device: Device, wanted: readonly string[]) {
  const seen: string[] = [];
  for (let turn = 0; turn < 300; turn += 1) {
    const now = JSON.stringify(listed(device));
    if (now === JSON.stringify(wanted)) return;
    if (now !== seen.at(-1)) seen.push(now);
    await tick();
  }
  throw new Error(`The uploads were ${seen.join(', then ')}`);
}
