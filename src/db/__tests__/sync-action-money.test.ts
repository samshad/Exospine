/** Plan §10 money-write table, Replace and Take over: a failed step, and the $45 receipt. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MinorUnits } from '@/domain';

import { addEntry, uploaded } from './helpers/sync-data';
import { createWorld, tick } from './helpers/sync-devices';
import {
  amountsOf,
  type ActionCase,
  CASES,
  copiesSince,
  copyAmounts,
  copyIds,
  expectStanding,
  REPLACING,
  standingOf,
  TAKING_OVER,
} from './helpers/sync-actions';
import { backupOf, noticeKinds, restoreOn } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** The write that replaces the data is the one that empties `entries`. */
const THE_REPLACE = /DELETE FROM "?entries\b/i;

/** The same action done again ends well, with `b`'s old data in a Safety Backup. */
async function goesThroughAgain(
  action: ActionCase,
  devices: Awaited<ReturnType<ActionCase['setUp']>>,
) {
  const old = copyIds(world);
  await action.act(devices.b);
  await devices.b.quiet();
  expect(await amountsOf(devices.b)).toEqual(action.after);
  const [copy] = copiesSince(world, old);
  // A good copy of the same data may be used again, so look at all of them.
  const held = [...copyIds(world)].map((id) => world.drive.files().find((file) => file.id === id));
  const amounts = [copy, ...held]
    .filter((file) => file?.properties.reason === action.reason)
    .map((file) => copyAmounts(file?.text ?? ''));
  expect(amounts).toContainEqual(action.before);
}

describe('§10 Safety Backup fails: nothing is changed', () => {
  it('Replace says safety-failed, keeps the data and the question', async () => {
    const devices = await REPLACING.setUp(world);
    const { b } = devices;
    const before = await standingOf(world, b);
    b.net.failAt('create');

    expect(await b.database.sync.replace()).toEqual({ kind: 'safety-failed' });
    await b.quiet();

    expect(b.net.failed()).toBe(true);
    await expectStanding(world, b, before);
    expect(noticeKinds(b)).toContain('join-choice');
    await goesThroughAgain(REPLACING, devices);
  });

  it('Take over keeps the data and takes over at a later check', async () => {
    const devices = await TAKING_OVER.setUp(world);
    const { b } = devices;
    const before = await standingOf(world, b);
    b.net.failAt('create');

    await b.check();

    expect(b.net.failed()).toBe(true);
    await expectStanding(world, b, before);
    expect(noticeKinds(b)).not.toContain('restored');
    expect(b.status().trouble).toBe('failed');
    await goesThroughAgain(TAKING_OVER, devices);
  });
});

describe('§10 storage refuses the replace: the old data stays whole', () => {
  it.each(CASES)('$name', async (action) => {
    const devices = await action.setUp(world);
    const { b } = devices;
    const before = await standingOf(world, b);
    b.disk.failWrite({ matching: THE_REPLACE });

    await action.act(b);
    await b.quiet();

    const { copies, ...rest } = await standingOf(world, b);
    const { copies: earlier, ...held } = before;
    expect(rest).toEqual(held);
    // The Safety Backup was made first.
    expect(copies).toHaveLength(earlier.length + 1);
    expect(noticeKinds(b)).not.toContain('restored');
    await goesThroughAgain(action, devices);
  });

  it('Replace answers failed, and the question stays', async () => {
    const { b } = await REPLACING.setUp(world);
    b.disk.failWrite({ matching: THE_REPLACE });

    expect(await b.database.sync.replace()).toEqual({ kind: 'failed' });
    await b.quiet();

    expect(noticeKinds(b)).toContain('join-choice');
    expect(await amountsOf(b)).toEqual({ tea: 1200 });
  });
});

describe('§10 the answer is lost', () => {
  it.each(CASES)(
    '$name, the replace is stored: the epoch shows it, and it goes on',
    async (action) => {
      const { b } = await action.setUp(world);
      const old = copyIds(world);
      b.disk.failWrite({ matching: THE_REPLACE, done: true });

      await action.act(b);
      await b.quiet();
      await b.check();

      expect(await amountsOf(b)).toEqual(action.after);
      expect((await b.query("SELECT value FROM sync_state WHERE key = 'epoch'"))[0]).toEqual({
        value: '1',
      });
      expect(noticeKinds(b)).not.toContain('join-choice');
      const file = (await uploaded(world.drive, b)).entries.map((row) => [row.id, row.amount]);
      expect(Object.fromEntries(file)).toEqual(action.after);
      expect(copiesSince(world, old).map((one) => copyAmounts(one.text))).toEqual([action.before]);
    },
  );

  it.each(CASES)('$name, the Safety Backup is made: nothing is replaced yet', async (action) => {
    const devices = await action.setUp(world);
    const { b } = devices;
    const held = await amountsOf(b);
    world.drive.loseAnswer('create');

    await action.act(b);
    await b.quiet();

    expect(await amountsOf(b)).toEqual(held);
    expect(noticeKinds(b)).not.toContain('restored');
    await goesThroughAgain(action, devices);
  });
});

describe('§10 a $45 receipt just as another Device restores', () => {
  it('uploaded before the Restore: it ends in the Safety Backup only', async () => {
    const a = await world.device();
    await addEntry(a, 'old', 1000, { amount: 1100 as MinorUnits });
    await a.quiet();
    const backup = await backupOf(a);
    const b = await world.device();
    await addEntry(b, 'receipt', 1000, { amount: 4500 as MinorUnits });
    await b.quiet();
    expect((await uploaded(world.drive, b)).entries.map((row) => row.amount).sort()).toEqual([
      1100, 4500,
    ]);
    const old = copyIds(world);

    await restoreOn(a, backup);
    await b.check();

    for (const device of [a, b]) expect(await amountsOf(device)).toEqual({ old: 1100 });
    expect(noticeKinds(b)).toContain('restored');
    const mine = copiesSince(world, old).filter((one) => one.properties.reason === 'take-over');
    expect(mine.map((one) => copyAmounts(one.text))).toEqual([{ old: 1100, receipt: 4500 }]);
    for (const device of [a, b]) {
      const file = (await uploaded(world.drive, device)).entries;
      expect(file.map((row) => [row.id, row.amount])).toEqual([['old', 1100]]);
    }
  });

  it('whose upload lands after the marker: the same, never back in the data', async () => {
    const a = await world.device();
    await addEntry(a, 'old', 1000, { amount: 1100 as MinorUnits });
    await a.quiet();
    const backup = await backupOf(a);
    const b = await world.device();
    const old = copyIds(world);
    const release = b.net.hold('update');
    const sent = b.net.sent.length;
    await addEntry(b, 'receipt', 1000, { amount: 4500 as MinorUnits });
    await vi.waitFor(() => {
      expect(b.net.sent.slice(sent).map((one) => one.op)).toContain('update');
    });
    await tick();

    await restoreOn(a, backup);
    release();
    await b.quiet();
    await world.settle();

    for (const device of [a, b]) expect(await amountsOf(device)).toEqual({ old: 1100 });
    expect(noticeKinds(b)).toContain('restored');
    const mine = copiesSince(world, old).filter((one) => one.properties.reason === 'take-over');
    expect(mine.map((one) => copyAmounts(one.text))).toEqual([{ old: 1100, receipt: 4500 }]);
    for (const device of [a, b]) {
      const file = (await uploaded(world.drive, device)).entries;
      expect(file.map((row) => [row.id, row.amount])).toEqual([['old', 1100]]);
    }
  });
});
