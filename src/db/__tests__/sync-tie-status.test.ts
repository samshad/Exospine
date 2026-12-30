/** Plan §8 and §9 (QB1): the Account Tie, the status and the order of the notices. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FAKE_REFRESH_ANSWER } from '../testing/fake-login-port';
import {
  addEntry,
  deviceFiles,
  editEntry,
  entryIds,
  entryStatement,
  uploadedIds,
} from './helpers/sync-data';
import { createWorld, type Device, OTHER_PERSON, PERSON } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const signsInAs = (device: Device, account: typeof PERSON) => {
  device.login.answerRefresh({ status: 200, body: { ...FAKE_REFRESH_ANSWER, ...account } });
};

const drive = () => world.drive.files().map(({ name, revision }) => `${name} ${revision}`);

// Plan §11 "before the first status": the screen waits while the service says it is not read.
describe('§9 the first status', () => {
  it('a fresh Device whose Sync has not started yet is not ready', async () => {
    const a = await world.device({ connect: false });

    expect(a.status().ready).toBe(false);

    await a.connect();
    expect(a.status().ready).toBe(true);
  });
});

describe('§8 the Account Tie', () => {
  it('signed in with another account: wrong-account, and Drive is not touched', async () => {
    const a = await world.device({ seed: [entryStatement('rent')] });
    const before = { files: drive(), sent: a.net.sent.length };
    signsInAs(a, OTHER_PERSON);

    await a.restart();
    await addEntry(a, 'coffee');
    await a.quiet();
    await a.check();

    expect(a.status().notices).toEqual([{ kind: 'wrong-account', tiedEmail: PERSON.email }]);
    expect(a.status().tie).toEqual({ email: PERSON.email });
    expect(a.net.sent).toHaveLength(before.sent);
    expect(drive()).toEqual(before.files);
    expect(await entryIds(a)).toEqual(['coffee', 'rent']);

    signsInAs(a, PERSON);
    await a.restart();
    await a.check();
    expect(a.status().notices).toEqual([]);
    expect(await uploadedIds(world.drive, a)).toEqual(['coffee', 'rent']);
  });

  it('signed out: activity off, nothing sent, the tie stays', async () => {
    const a = await world.device({ seed: [entryStatement('rent')] });

    await a.database.session.signOut();
    await a.quiet();
    const sent = a.net.sent.length;
    await addEntry(a, 'coffee');
    await a.quiet();
    await a.check();

    expect(a.status()).toMatchObject({ activity: 'off', tie: { email: PERSON.email } });
    expect(a.net.sent).toHaveLength(sent);
    expect(deviceFiles(world.drive)).toHaveLength(1);
    expect(await uploadedIds(world.drive, a)).toEqual(['rent']);
  });
});

describe('§6 no request without a token', () => {
  it('the harness refuses a signed-out Device without touching Drive', async () => {
    const a = await world.device();
    await a.database.session.signOut();
    const sent = a.net.sent.length;

    const answer = await a.net.create('v1-device-x.json', {}, '{}');

    expect(answer).toMatchObject({ ok: false, error: { fault: 'signed-out' } });
    expect(a.net.sent).toHaveLength(sent);
    expect(deviceFiles(world.drive)).toHaveLength(1);
  });

  it('signed out half way through a run: the save waits and nothing uploads', async () => {
    const a = await world.device();
    const release = world.drive.hold('list');
    const sent = a.net.sent.length;
    await addEntry(a, 'coffee');
    await vi.waitFor(() => {
      expect(a.net.sent.length).toBeGreaterThan(sent);
    });

    await a.database.session.signOut();
    release();
    await a.quiet();

    expect(a.net.sent.slice(sent).map((one) => one.op)).toEqual(['list']);
    expect(await uploadedIds(world.drive, a)).toEqual([]);
    expect(a.status()).toMatchObject({ activity: 'off', waiting: 1 });
    expect(await entryIds(a)).toEqual(['coffee']);
  });
});

describe('§9 status and notices', () => {
  it('counts changed items that wait and moves lastUploadAt only on a good upload', async () => {
    const a = await world.device();
    const first = a.status();
    expect(first).toMatchObject({
      ready: true,
      activity: 'up-to-date',
      waiting: 0,
      trouble: null,
      damaged: [],
      notices: [],
      tie: { email: PERSON.email },
    });
    expect(first.lastUploadAt).toEqual(expect.any(Number));

    a.net.setOffline(true);
    await addEntry(a, 'coffee');
    await addEntry(a, 'tea');
    await editEntry(a, 'tea', { amount: 1300 }, 2000);
    await a.quiet();
    expect(a.status()).toMatchObject({ waiting: 2, lastUploadAt: first.lastUploadAt });

    a.net.setOffline(false);
    await a.check();
    expect(a.status()).toMatchObject({ waiting: 0, activity: 'up-to-date' });
    expect(a.status().lastUploadAt).toBeGreaterThan(first.lastUploadAt ?? 0);
  });

  it('a refused login is sign-in-expired, listed after newer-version', async () => {
    const a = await world.device({ seed: [entryStatement('rent')] });
    const file = deviceFiles(world.drive)[0];
    if (!file) throw new Error('no file');
    const envelope = JSON.parse(file.text) as { migrations: string[] };
    world.drive.seed(
      'v1-device-later.json',
      JSON.stringify({ ...envelope, migrations: [...envelope.migrations, '0999-later'] }),
      { ...file.properties, deviceName: 'Phone' },
    );
    await a.check();

    a.login.answerRefresh({ status: 401 });
    await a.database.session.getAccessToken({ fresh: true });
    await a.quiet();

    expect(a.status().notices.map((notice) => notice.kind)).toEqual([
      'newer-version',
      'sign-in-expired',
    ]);
  });
});
