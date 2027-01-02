// @vitest-environment node
/** Plan §5: discard after a save has landed, and Try again after signing back in. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FAKE_REFRESH_ANSWER } from '../testing/fake-login-port';
import { addOne, files, ownerOf, RENT, settle } from './attachment-uploads-owners-setup';
import { createWorld, OTHER_PERSON, PERSON } from './helpers/sync-devices';
import { listed, storeOf, untilListed, uploadDevice } from './helpers/sync-uploads';
import { addHeld, aWhile, gatedDrive, untilStates } from './helpers/sync-uploads-sending';

const world = createWorld();
afterEach(() => {
  vi.useRealTimers();
  world.end();
});

describe('upload store gaps', () => {
  it('discard after a save has landed keeps the upload and never trashes its file', async () => {
    const { device, drive } = await uploadDevice(world);
    vi.useFakeTimers();
    const id = addOne(device, 'a.png');
    await untilListed(device, ['a.png done']);

    storeOf(device).claim([id], RENT).landed();
    storeOf(device).discard(id);
    await settle();

    expect(listed(device)).toEqual(['a.png done']);
    expect(ownerOf(device, id)).toEqual({ kind: 'entry', entryId: 'rent' });
    expect(drive.calls).not.toContain('trash');
    expect(files(drive)).toEqual(['a.png']);
  });

  it('Try again after signing back in as the same account finishes an upload failed signed-out', async () => {
    const gated = gatedDrive();
    const { device, drive } = await uploadDevice(world, {}, gated.drive);
    const [upload] = addHeld(device, 'a.png');
    const id = upload?.id ?? '';
    await untilStates(device, { 'a.png': 'sending' });
    await gated.untilStarted('a.png');

    // signOut() leaves SessionService in local-only on this Database; account switch triggers the
    // same failed signed-out transition and lets the same store return to PERSON in-process.
    device.login.answerRefresh({ status: 200, body: { ...FAKE_REFRESH_ANSWER, ...OTHER_PERSON } });
    await device.database.session.getAccessToken({ fresh: true });
    await untilStates(device, { 'a.png': 'failed signed-out' });
    gated.endAll();
    await aWhile();
    expect(drive.files()).toEqual([]);

    device.login.answerRefresh({ status: 200, body: { ...FAKE_REFRESH_ANSWER, ...PERSON } });
    await device.database.session.getAccessToken({ fresh: true });
    expect(device.database.session.getState()).toMatchObject({
      kind: 'signed-in',
      accountId: PERSON.accountId,
    });
    await device.quiet();
    storeOf(device).retry(id);
    await gated.end('a.png');
    await untilStates(device, { 'a.png': 'done' });

    expect(drive.files()).toMatchObject([{ name: 'a.png', size: 8, rowId: id }]);
    expect(drive.files()).toHaveLength(1);
    expect(drive.trashedFiles()).toEqual([]);
  });
});
