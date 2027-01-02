// @vitest-environment node
/** Facts "Faults" and "A retry makes no second file". */
import { afterEach, describe, expect, it } from 'vitest';

import { FAKE_REFRESH_ANSWER } from '../testing/fake-login-port';
import { RENT } from './attachment-uploads-owners-setup';
import { createWorld, OTHER_PERSON } from './helpers/sync-devices';
import { storeOf, uploadDevice } from './helpers/sync-uploads';
import {
  addHeld,
  aWhile,
  gatedDrive,
  stateByName,
  untilStates,
  uploadNamed,
} from './helpers/sync-uploads-sending';

const world = createWorld();
afterEach(() => {
  world.end();
});

describe('Try again', () => {
  it('puts the failed file at the end of the line', async () => {
    const { drive, started, end } = gatedDrive();
    const { device } = await uploadDevice(world, {}, drive);
    const [a] = addHeld(device, 'a.png', 'b.png', 'c.png', 'd.png');
    drive.failNext('upload', 'full');
    await end('a.png');
    await untilStates(device, {
      'a.png': 'failed full',
      'b.png': 'sending',
      'c.png': 'sending',
      'd.png': 'waiting',
    });

    storeOf(device).retry(a?.id ?? '');
    await untilStates(device, {
      'a.png': 'waiting',
      'b.png': 'sending',
      'c.png': 'sending',
      'd.png': 'waiting',
    });

    await end('b.png');
    await untilStates(device, {
      'a.png': 'waiting',
      'b.png': 'done',
      'c.png': 'sending',
      'd.png': 'sending',
    });
    await end('c.png');
    await untilStates(device, {
      'a.png': 'sending',
      'b.png': 'done',
      'c.png': 'done',
      'd.png': 'sending',
    });
    expect(started).toEqual(['a.png', 'b.png', 'c.png', 'd.png', 'a.png']);
  });

  it('changes nothing for a file that waits, is being sent or is done', async () => {
    const { drive, started, end, endAll } = gatedDrive();
    const { device } = await uploadDevice(world, {}, drive);
    const uploads = addHeld(device, 'a.png', 'b.png', 'c.png', 'd.png');
    await end('a.png');
    const standing = {
      'a.png': 'done',
      'b.png': 'sending',
      'c.png': 'sending',
      'd.png': 'waiting',
    };
    await untilStates(device, standing);
    const list = storeOf(device).getUploads();

    for (const upload of uploads) storeOf(device).retry(upload.id);
    storeOf(device).retry('not-on-the-list');
    await aWhile();

    expect(storeOf(device).getUploads()).toBe(list);
    expect(started).toEqual(['a.png', 'b.png', 'c.png']);
    endAll();
    await end('d.png');
    await untilStates(device, {
      'a.png': 'done',
      'b.png': 'done',
      'c.png': 'done',
      'd.png': 'done',
    });
    expect(started).toEqual(['a.png', 'b.png', 'c.png', 'd.png']);
    expect(drive.files()).toHaveLength(4);
  });
});

describe('Try again on a failed file that a save names', () => {
  it('does nothing, while the save is under way and after it has landed', async () => {
    const { device, drive } = await uploadDevice(world);
    drive.failNext('upload', 'full');
    const [upload] = addHeld(device, 'a.png');
    const id = upload?.id ?? '';
    await untilStates(device, { 'a.png': 'failed full' });
    const save = storeOf(device).claim([id], RENT);
    const asked = [...drive.calls];
    const retried = async () => {
      storeOf(device).retry(id);
      await aWhile();
      expect(stateByName(device)).toEqual({ 'a.png': 'failed full' });
      expect(drive.calls).toEqual(asked);
      expect(drive.files()).toEqual([]);
    };

    await retried();
    save.landed();
    await retried();
  });
});

/** Drive stores the file, and its answer never arrives. */
async function storedButUnanswered() {
  const { device, drive } = await uploadDevice(world);
  drive.loseAnswer('upload');
  const [upload] = addHeld(device, 'a.png');
  await untilStates(device, { 'a.png': 'failed offline' });
  expect(drive.files().map(({ id }) => id)).toEqual(['fake-file-1']);
  return { device, drive, id: upload?.id ?? '' };
}

describe('a retry makes no second file', () => {
  it('under the same account it ends done with the same Drive id', async () => {
    const { device, drive, id } = await storedButUnanswered();

    storeOf(device).retry(id);
    await untilStates(device, { 'a.png': 'done' });

    expect(uploadNamed(device, 'a.png').driveFileId).toBe('fake-file-1');
    expect(drive.files().map((file) => file.id)).toEqual(['fake-file-1']);
    expect(drive.trashedFiles()).toEqual([]);
  });

  it('under another account it gets a new Drive id and leaves the old file alone', async () => {
    const { device, drive, id } = await storedButUnanswered();
    const [old] = drive.files();

    device.login.answerRefresh({ status: 200, body: { ...FAKE_REFRESH_ANSWER, ...OTHER_PERSON } });
    await device.database.session.getAccessToken({ fresh: true });
    expect(device.database.session.getState()).toMatchObject({
      accountId: OTHER_PERSON.accountId,
    });
    await device.quiet();
    storeOf(device).retry(id);
    await untilStates(device, { 'a.png': 'done' });

    expect(uploadNamed(device, 'a.png').driveFileId).toBe('fake-file-2');
    expect(drive.files().map((file) => file.id)).toEqual(['fake-file-1', 'fake-file-2']);
    expect(drive.files()[0]).toEqual(old);
    expect(drive.trashedFiles()).toEqual([]);
    expect(drive.calls).not.toContain('trash');
  });
});
