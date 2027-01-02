/** Short ways for the tests of who keeps an upload and when its file goes to the trash. */
import type { EntryId } from '@/domain';

import type { FakeAttachmentDrive } from '../testing/fake-attachment-drive';
import { type Device, tick } from './helpers/sync-devices';
import { picked, storeOf } from './helpers/sync-uploads';

export const RENT = 'rent' as EntryId;

/** Long enough in real time for a call to the fake Drive that nothing holds. */
export const settle = () => tick(200);

/** Every file in the fake Drive, oldest first: "a.png", "b.png trashed". */
export const files = (drive: FakeAttachmentDrive) =>
  drive.files().map(({ name, trashed }) => (trashed ? `${name} trashed` : name));

/** Waits in real time, also under fake timers. */
export async function until(holds: () => boolean) {
  for (let turn = 0; turn < 300; turn += 1) {
    if (holds()) return;
    await tick();
  }
  throw new Error('It never came true');
}

/** Picks the files in one go and gives their ids in the same order. */
export const add = (device: Device, ...names: string[]) =>
  storeOf(device)
    .add(names.map((name) => picked(name)))
    .map(({ id }) => id);

export function addOne(device: Device, name: string) {
  const [id] = add(device, name);
  if (id === undefined) throw new Error(`${name} was not added`);
  return id;
}

export const ownerOf = (device: Device, id: string) =>
  storeOf(device)
    .getUploads()
    .find((upload) => upload.id === id)?.owner;
