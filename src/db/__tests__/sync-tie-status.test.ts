/** Plan §8 and §9 (QB1): the Account Tie, the status and the order of the notices. */
import { afterEach, describe, expect, it } from 'vitest';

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
    const changing = a.net.sent
      .slice(before.sent)
      .filter((one) => ['create', 'update', 'remove'].includes(one.op));
    expect(changing).toEqual([]);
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
