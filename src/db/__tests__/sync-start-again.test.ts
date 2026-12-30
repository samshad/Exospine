/** Plan §10: Start Again on a Device that is removed and also behind. */
import { afterEach, describe, expect, it } from 'vitest';

import { deleteEntry } from './helpers/sync-data';
import { copiesFor, everywhere, literal } from './helpers/sync-replace-checks';
import { createWorld } from './helpers/sync-devices';
import { removeDevice, withOlderBackup } from './helpers/sync-replace-rows';
import { behindBack, noticeKinds, restoreOn } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

describe('§10 Start Again, removed and behind', () => {
  it('does not bring the old data back', async () => {
    const { a, b, backup } = await withOlderBackup(world);
    await behindBack(b, async () => {
      await restoreOn(a, backup);
    });
    await removeDevice(world, b);
    await b.check();
    expect(noticeKinds(b)).toEqual(['removed']);

    expect(await b.database.sync.startAgain()).toEqual({ kind: 'done' });
    await b.quiet();
    await world.settle();

    await everywhere(world.drive, [a, b], ['old']);
    // What only `b` still had is in a Safety Backup.
    expect(copiesFor(world.drive, 'take-over')).toContainEqual(literal(['later', 'old']));
  });
});

describe('§10 Start Again after a removal', () => {
  it('does not bring back what was deleted meanwhile', async () => {
    const { a, b } = await withOlderBackup(world);
    await removeDevice(world, b);
    await b.check();
    expect(noticeKinds(b)).toEqual(['removed']);
    await deleteEntry(a, 'later', 2000);
    await a.quiet();

    expect(await b.database.sync.startAgain()).toEqual({ kind: 'done' });
    await b.quiet();
    await world.settle();

    await everywhere(world.drive, [a, b], ['old']);
  });
});
