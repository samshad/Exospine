/** Plan §10 money-write table, Replace and Take over: two presses, a lost connection, a waiting save. */
import { afterEach, describe, expect, it } from 'vitest';

import type { MinorUnits } from '@/domain';

import { entryStatement, uploaded } from './helpers/sync-data';
import { createWorld } from './helpers/sync-devices';
import {
  amountsOf,
  CASES,
  copiesSince,
  copyAmounts,
  copyIds,
  expectStanding,
  REPLACING,
  standingOf,
  TAKING_OVER,
} from './helpers/sync-actions';
import { noticeKinds } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

const receipt = entryStatement('receipt', 1000, { amount: 4500 as MinorUnits });

const inFile = async (device: Parameters<typeof uploaded>[1]) =>
  Object.fromEntries(
    (await uploaded(world.drive, device)).entries.map((row) => [row.id, row.amount]),
  );

describe('§10 pressed twice: one action', () => {
  it('Replace pressed twice makes one Safety Backup and one replace', async () => {
    const { b } = await REPLACING.setUp(world);
    const old = copyIds(world);

    const answers = await Promise.all([b.database.sync.replace(), b.database.sync.replace()]);
    await b.quiet();

    expect(answers).toContainEqual({ kind: 'done' });
    expect(await amountsOf(b)).toEqual({ rent: 1100 });
    expect(await inFile(b)).toEqual({ rent: 1100 });
    expect(copiesSince(world, old).map((one) => copyAmounts(one.text))).toEqual([{ tea: 1200 }]);
  });

  it('two checks at once take over once', async () => {
    const { b } = await TAKING_OVER.setUp(world);
    const old = copyIds(world);

    b.database.sync.checkNow();
    b.database.sync.checkNow();
    await b.quiet();

    expect(await amountsOf(b)).toEqual(TAKING_OVER.after);
    expect(copiesSince(world, old).map((one) => copyAmounts(one.text))).toEqual([
      TAKING_OVER.before,
    ]);
    expect(noticeKinds(b)).toEqual(['restored']);
  });
});

describe('§10 the connection drops after the replace', () => {
  it.each(CASES)('$name: the new data is here and the upload waits', async (action) => {
    const { b } = await action.setUp(world);
    const files = (await standingOf(world, b)).files;
    b.disk.meanwhile(/DELETE FROM "?entries\b/i, () => {
      b.net.setOffline(true);
      return Promise.resolve();
    });

    await action.act(b);
    await b.quiet();

    expect(b.disk.happened()).toBe(true);
    expect(await amountsOf(b)).toEqual(action.after);
    expect(b.status().activity).toBe('offline');
    expect((await standingOf(world, b)).files).toEqual(files);

    b.net.setOffline(false);
    await b.check();

    expect(await inFile(b)).toEqual(action.after);
    expect(b.status()).toMatchObject({ activity: 'up-to-date', waiting: 0 });
  });
});

describe('§10 a save waits in the Save Tracker', () => {
  it.each(CASES)('$name does not start while the save cannot be stored', async (action) => {
    const { b } = await action.setUp(world);
    const stuck = await b.save('entry:stuck', [{ sql: 'INSERT INTO no_such_table VALUES (1)' }]);
    expect(stuck.saved).toBe(false);
    const before = await standingOf(world, b);

    const answer = await action.act(b);
    await b.quiet();

    expect(b.database.tracker.waiting('entry:stuck')).toBeDefined();
    if (action === REPLACING) expect(answer).toEqual({ kind: 'saving' });
    await expectStanding(world, b, before);
  });

  it.each(CASES)(
    '$name waits for the save, whose 45 dollars are in the Safety Backup',
    async (action) => {
      const { b } = await action.setUp(world);
      const old = copyIds(world);
      b.disk.failWrite();
      expect((await b.save('entry:receipt', [receipt])).saved).toBe(false);

      await action.act(b);
      await b.quiet();

      expect(await amountsOf(b)).toEqual(action.after);
      const made = copiesSince(world, old).map((one) => copyAmounts(one.text));
      const withReceipt = { ...action.before, receipt: 4500 };
      // A take-over is Sync's own: one copy, and it has the receipt (Boss Man, on §10).
      if (action === TAKING_OVER) expect(made).toEqual([withReceipt]);
      else expect(made).toContainEqual(withReceipt);
    },
  );
});
