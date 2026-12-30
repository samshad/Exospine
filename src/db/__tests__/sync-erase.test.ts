/** Plan §9, §10: Erase All Data beside another Device, offline and signed out. */
import { afterEach, describe, expect, it } from 'vitest';

import { entryIds, ownFileName } from './helpers/sync-data';
import { heldMoney, literal, type Named, paid, startAtEpoch } from './helpers/sync-replace-checks';
import { createWorld, type Device, OTHER_PERSON, tick } from './helpers/sync-devices';
import { erasedDrive, fileNames, seedOtherFiles } from './helpers/sync-replace-rows';
import { noticeKinds } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** Both hold `old`, at epoch 3. */
async function two() {
  startAtEpoch(world.drive, 3);
  const a = await world.device({ seed: [paid('old')] });
  const b = await world.device();
  return { a, b };
}

async function erase(device: Device) {
  const answer = await device.database.sync.eraseAll();
  await device.quiet();
  return answer;
}

/** The other Device keeps its data, shows `erased`, and has no file in Drive. */
async function toldAndKept(a: Device, ids: Named[]) {
  expect(noticeKinds(a)).toEqual(['erased']);
  expect(await heldMoney(a)).toEqual(literal(ids));
  expect(fileNames(world.drive)).not.toContain(await ownFileName(a));
}

describe('§10 Erase All Data: the files', () => {
  it('deletes unknown names, Safety Backups and the inbox, and clears this Device', async () => {
    const { a, b } = await two();
    seedOtherFiles(world.drive);

    expect(await erase(b)).toEqual({ kind: 'done' });
    await world.settle();

    expect(fileNames(world.drive)).toEqual(['v1-epoch.json']);
    erasedDrive(world, 4);
    expect(await entryIds(b)).toEqual([]);
    expect(b.status()).toMatchObject({ job: null, tie: null });
    expect(b.login.count('signOut')).toBe(1);
    await toldAndKept(a, ['old']);
  });

  it('clears this Device only when all files are gone', async () => {
    const { b } = await two();
    seedOtherFiles(world.drive);
    world.drive.failNext('remove', 'failed', { skip: 1 });

    expect(await erase(b)).toEqual({ kind: 'waiting' });
    expect(await entryIds(b)).toEqual(['old']);
    expect(b.status().job).toBe('erase');

    await b.check();
    expect(b.status().job).toBeNull();
    expect(await entryIds(b)).toEqual([]);
    erasedDrive(world, 4);
  });
});

describe('§9 an upload during an erase, and one that lands after it', () => {
  it('a save made during the erase is not uploaded', async () => {
    const { a, b } = await two();
    const release = world.drive.hold('remove');
    const erasing = b.database.sync.eraseAll();
    for (let turn = 0; turn < 500 && !world.drive.calls.includes('remove'); turn += 1) await tick();
    const sent = a.net.sent.length;
    await a.save('entry:later', [paid('later')]);
    // `a` reads the marker, and its own `remove` of its file waits behind the same hold.
    for (
      let turn = 0;
      turn < 500 && !a.net.sent.slice(sent).some((one) => one.op === 'download');
      turn += 1
    )
      await tick();
    release();
    await erasing;
    await a.quiet();
    await b.quiet();
    expect(a.net.sent.slice(sent).filter((one) => ['create', 'update'].includes(one.op))).toEqual(
      [],
    );
    await a.check();

    await toldAndKept(a, ['later', 'old']);
    erasedDrive(world, 4);
  });

  it('an upload that lands after the erase is deleted by its own Device', async () => {
    // `two` seeds a marker, so the erase updates it and creates nothing.
    const { a, b } = await two();
    const name = await ownFileName(a);
    await world.drive.remove(world.drive.files().find((file) => file.name === name)?.id ?? '');
    const sent = a.net.sent.length;
    const release = world.drive.hold('create');
    await a.save('entry:later', [paid('later')]);
    const creating = () => a.net.sent.slice(sent).some((one) => one.op === 'create');
    for (let turn = 0; turn < 500 && !creating(); turn += 1) await tick();
    expect(creating()).toBe(true);
    await erase(b);
    erasedDrive(world, 4);

    release();
    await a.quiet();

    expect(a.net.sent.slice(sent).map((one) => one.op)).toContain('remove');
    await toldAndKept(a, ['later', 'old']);
    erasedDrive(world, 4);
  });

  it('a save that waits on the other Device stays there and is not uploaded', async () => {
    const { a, b } = await two();
    a.net.setOffline(true);
    await a.save('entry:later', [paid('later')]);
    await a.quiet();
    await erase(b);
    a.net.setOffline(false);
    await a.check();

    await toldAndKept(a, ['later', 'old']);
    erasedDrive(world, 4);
  });
});

/** The Erase has begun and waits: the data is kept, and a new save is not uploaded. */
async function waitingWithoutUpload(b: Device) {
  expect(b.status().job).toBe('erase');
  const sent = b.net.sent.length;
  await b.save('entry:mine', [paid('mine')]);
  await b.quiet();
  expect(b.net.sent.slice(sent).filter((one) => ['create', 'update'].includes(one.op))).toEqual([]);
  expect(await heldMoney(b)).toEqual(literal(['mine', 'old']));
}

describe('§10 Erase All Data: offline and signed out', () => {
  it('offline half way: waits, also after a new start, then goes on', async () => {
    const { b } = await two();
    seedOtherFiles(world.drive);
    const release = world.drive.hold('remove');
    const erasing = b.database.sync.eraseAll();
    for (let turn = 0; turn < 500 && !world.drive.calls.includes('remove'); turn += 1) await tick();
    b.net.setOffline(true);
    release();
    expect(await erasing).toEqual({ kind: 'waiting' });
    await b.quiet();
    await waitingWithoutUpload(b);
    await b.restart();
    expect(b.status().job).toBe('erase');
    expect(await heldMoney(b)).toEqual(literal(['mine', 'old']));

    b.net.setOffline(false);
    await b.check();
    expect(b.status().job).toBeNull();
    expect(await entryIds(b)).toEqual([]);
    erasedDrive(world, 4);
  });

  it('signed out half way: goes on only with the account it began with', async () => {
    const { b } = await two();
    seedOtherFiles(world.drive);
    const release = world.drive.hold('remove');
    const erasing = b.database.sync.eraseAll();
    for (let turn = 0; turn < 500 && !world.drive.calls.includes('remove'); turn += 1) await tick();
    b.login.answerRefresh({ status: 401 });
    await b.database.session.signOut();
    release();
    await erasing;
    await b.quiet();

    expect(b.status().job).toBe('erase');
    expect(await entryIds(b)).toEqual(['old']);
    const left = fileNames(world.drive);
    expect(left).toContain('notes.txt');

    const signInAs = async (accountId: string, email: string) => {
      b.login.answerRefresh({
        status: 200,
        body: { accessToken: 'fake-token', expiresIn: 3600, accountId, email },
      });
      await b.restart({ signIn: true });
      await b.check();
    };
    await signInAs(OTHER_PERSON.accountId, OTHER_PERSON.email);
    expect(fileNames(world.drive)).toEqual(left);
    expect(await entryIds(b)).toEqual(['old']);

    await signInAs('account-1', 'person@example.com');
    expect(b.status().job).toBeNull();
    expect(await entryIds(b)).toEqual([]);
    erasedDrive(world, 4);
  });
});
