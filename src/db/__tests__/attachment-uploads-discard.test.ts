// @vitest-environment node
/** Plan §5 "Discard": off the list at once, its file to the trash, and only under its own account. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FAKE_REFRESH_ANSWER } from '../testing/fake-login-port';
import { add, addOne, files, RENT, settle, until } from './attachment-uploads-owners-setup';
import { createWorld, type Device, OTHER_PERSON, PERSON } from './helpers/sync-devices';
import { listed, storeOf, untilListed, uploadDevice } from './helpers/sync-uploads';

const world = createWorld();
afterEach(() => {
  vi.restoreAllMocks();
  world.end();
});

/** One upload that stays and one that a person takes off again, both held by a form. */
async function oneDone() {
  const { device, drive } = await uploadDevice(world);
  const id = addOne(device, 'gone.png');
  storeOf(device).hold([id]);
  await untilListed(device, ['gone.png done']);
  return { device, drive, id };
}

describe('Discard', () => {
  it('a waiting upload is off the list at once and is never sent; the others go on', async () => {
    const { device, drive } = await uploadDevice(world);
    const release = drive.hold('upload');
    const ids = add(device, 'one.png', 'two.png', 'gone.png');
    storeOf(device).hold(ids);
    await untilListed(device, ['one.png sending', 'two.png sending', 'gone.png waiting']);

    storeOf(device).discard(ids[2] ?? '');

    expect(listed(device)).toEqual(['one.png sending', 'two.png sending']);
    release();
    await untilListed(device, ['one.png done', 'two.png done']);
    await settle();
    expect(files(drive).toSorted()).toEqual(['one.png', 'two.png']);
  });

  it('a sending upload is off the list at once and its file is asked to the trash', async () => {
    const { device, drive } = await uploadDevice(world);
    const kept = addOne(device, 'kept.png');
    storeOf(device).hold([kept]);
    await untilListed(device, ['kept.png done']);
    const release = drive.hold('upload');
    const id = addOne(device, 'gone.png');
    storeOf(device).hold([id]);
    // Only a file whose bytes are on the way can be in Drive.
    await until(() => drive.calls.filter((op) => op === 'upload').length === 2);
    expect(listed(device)).toEqual(['kept.png done', 'gone.png sending']);

    storeOf(device).discard(id);

    expect(listed(device)).toEqual(['kept.png done']);
    release();
    await until(() => drive.calls.includes('trash'));
    expect(files(drive)).toEqual(['kept.png']);
  });

  it.each([
    { state: 'done', lost: false, shows: 'gone.png done' },
    { state: 'failed after its file was stored', lost: true, shows: 'gone.png failed offline' },
  ])('$state: off the list at once, the file in the trash, not deleted', async (row) => {
    const { device, drive } = await uploadDevice(world);
    const kept = addOne(device, 'kept.png');
    storeOf(device).hold([kept]);
    await untilListed(device, ['kept.png done']);
    if (row.lost) drive.loseAnswer('upload');
    const id = addOne(device, 'gone.png');
    storeOf(device).hold([id]);
    await untilListed(device, ['kept.png done', row.shows]);
    expect(files(drive)).toEqual(['kept.png', 'gone.png']);

    storeOf(device).discard(id);

    expect(listed(device)).toEqual(['kept.png done']);
    await until(() => drive.trashedFiles().length > 0);
    expect(files(drive)).toEqual(['kept.png', 'gone.png trashed']);
  });
});

describe('the move to the trash does not work', () => {
  it.each([
    {
      why: 'offline',
      fail: (drive: { goOffline(): void }) => {
        drive.goOffline();
      },
    },
    {
      why: 'Drive refuses it',
      fail: (drive: { failNext(op: 'trash', fault: 'failed'): void }) => {
        drive.failNext('trash', 'failed');
      },
    },
  ])('$why: the upload stays off the list and nothing is said', async ({ fail }) => {
    const { device, drive, id } = await oneDone();
    fail(drive);
    const said = (['error', 'warn', 'log'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => undefined),
    );

    storeOf(device).discard(id);
    await until(() => drive.calls.includes('trash'));
    await settle();

    expect(listed(device)).toEqual([]);
    expect(said.flatMap((spy) => spy.mock.calls)).toEqual([]);
    expect(files(drive)).toEqual(['gone.png']);
  });
});

/** The sign-in is renewed and answers for `account`, with the same tab and the same uploads. */
async function renewsAs(device: Device, account: typeof PERSON) {
  device.login.answerRefresh({ status: 200, body: { ...FAKE_REFRESH_ANSWER, ...account } });
  await device.database.session.getAccessToken({ fresh: true });
  await device.quiet();
  expect(device.database.session.getState()).toMatchObject({ accountId: account.accountId });
}

describe('the trash only under the account the file was sent with', () => {
  it.each([
    { then: 'another account', account: OTHER_PERSON, asked: 0, left: 'gone.png' },
    { then: 'the same account', account: PERSON, asked: 1, left: 'gone.png trashed' },
  ])('then $then signs in: $left', async ({ account, asked, left }) => {
    const { device, drive, id } = await oneDone();
    await renewsAs(device, account);
    expect(listed(device)).toEqual(['gone.png done']);

    storeOf(device).discard(id);
    await settle();

    expect(listed(device)).toEqual([]);
    expect(drive.calls.filter((op) => op === 'trash')).toHaveLength(asked);
    expect(files(drive)).toEqual([left]);
  });
});

/** One upload held by a form; with `lost`, Drive stores the file and its answer never arrives. */
async function oneStored(lost: boolean) {
  const { device, drive } = await uploadDevice(world);
  if (lost) drive.loseAnswer('upload');
  const id = addOne(device, 'gone.png');
  storeOf(device).hold([id]);
  await untilListed(device, [lost ? 'gone.png failed offline' : 'gone.png done']);
  expect(files(drive)).toEqual(['gone.png']);
  return { device, drive, id };
}

describe('the trash goes by the account of the last send', () => {
  it('sent again under a second account: only that second file is trashed', async () => {
    const { device, drive, id } = await oneStored(true);
    await renewsAs(device, OTHER_PERSON);
    storeOf(device).retry(id);
    await untilListed(device, ['gone.png done']);

    storeOf(device).discard(id);
    await until(() => drive.trashedFiles().length > 0);
    await settle();

    expect(listed(device)).toEqual([]);
    expect(drive.trashedFiles().map((file) => file.id)).toEqual(['fake-file-2']);
    expect(files(drive)).toEqual(['gone.png', 'gone.png trashed']);
  });

  it.each<{ what: string; lost: boolean; take: (device: Device, id: string) => void }>([
    {
      what: 'discarded after its answer was lost',
      lost: true,
      take: (device, id) => {
        storeOf(device).discard(id);
      },
    },
    {
      what: 'saved and finished with "trash"',
      lost: false,
      take: (device, id) => {
        storeOf(device).claim([id], RENT).landed();
        storeOf(device).finish(id, 'trash');
      },
    },
  ])('$what under another account: Drive is not asked', async ({ lost, take }) => {
    const { device, drive, id } = await oneStored(lost);
    await renewsAs(device, OTHER_PERSON);

    take(device, id);
    await settle();

    expect(listed(device)).toEqual([]);
    expect(drive.calls).not.toContain('trash');
    expect(files(drive)).toEqual(['gone.png']);
  });
});
