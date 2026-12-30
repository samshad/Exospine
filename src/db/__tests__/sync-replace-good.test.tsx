/** Plan §10: the good path of each row of task 4, whole, without a cut. */
import { afterEach, describe, expect, it } from 'vitest';

import { CLEAR } from './helpers/sync-clear';
import { getDevicePreference } from '../repositories/device-preferences-repository';
import { createWorld } from './helpers/sync-devices';
import { AFTER_ERASE, AFTER_REMOVAL, ERASE, RESTORE } from './helpers/sync-replace-rows';

const world = createWorld();
afterEach(() => {
  world.end();
});

describe('§10 the good path, whole', () => {
  it.each([
    ['Restore a file, tied', RESTORE, 0],
    ['Erase All Data', ERASE, 1],
    ['Start Again after an erase', AFTER_ERASE, 0],
    ['Start Again after a removal', AFTER_REMOVAL, 0],
    ['Clear This Device, changes waiting', CLEAR, 1],
  ])('%s', async (_name, row, signOuts) => {
    const { a, b } = await row.setUp(world);
    await row.act(b);
    await b.quiet();
    await world.settle();
    await row.done(world, a, b);
    expect(b.login.count('signOut')).toBe(signOuts);
    const tie = await getDevicePreference(b.database.client, 'syncTie');
    expect(tie === null).toBe(signOuts === 1);
  });
});
