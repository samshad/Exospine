/** Plan §4 and §10 (QB1): the brake between two whole Devices. */
import { afterEach, describe, expect, it } from 'vitest';

import { utcMillis } from '@/domain';

import { insertMarkerStatement } from '../repositories/marker-statements';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { addEntry, entryIds, entryStatement, ownFileName, uploadedIds } from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';
import { noticeKinds, numbered, removedElsewhere, safetyFiles } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** The stored items of the kinds these two Devices have. */
const liveItems = async (device: Device) => {
  const rows = await device.query<{ n: number }>(
    `SELECT (SELECT COUNT(*) FROM entries) + (SELECT COUNT(*) FROM accounts)
       + (SELECT COUNT(*) FROM categories) AS n`,
  );
  return rows[0]?.n ?? 0;
};

describe('§4 limits of the brake', () => {
  it.each([
    ['21 of 300 items stop it', 280, 21, true],
    ['20 of 300 items do not', 280, 20, false],
    ['5 items that are over 10% stop it', 5, 5, true],
    ['4 items are no brake, though over 10%', 4, 4, false],
    ['5 items that are under 10% do not', 100, 5, false],
  ])('%s', async (_, total, gone, stops) => {
    const { b, ids, kept } = await removedElsewhere(world, total, gone);
    const share = gone / (await liveItems(b));
    if (total === 280) expect(share).toBeLessThan(0.1);
    else expect(share > 0.1).toBe(total < 100);

    await b.check();

    expect(noticeKinds(b).includes('brake')).toBe(stops);
    expect(await entryIds(b)).toEqual(stops ? ids : kept);
  });
});

describe('§4 while the brake asks', () => {
  it('names the count and the Device, and merges and uploads nothing', async () => {
    const { a, b, ids } = await removedElsewhere(world, 22, 21);
    const name = await ownFileName(a);
    const file = world.drive.files().find((one) => one.name === name);
    await b.check();

    expect(b.status().notices).toEqual([
      { kind: 'brake', count: 21, device: file?.properties['deviceName'] },
    ]);
    const sent = b.net.sent.length;
    await addEntry(a, 'from-a');
    await a.quiet();
    await addEntry(b, 'from-b');
    await b.quiet();
    await b.check();

    expect(await entryIds(b)).toEqual([...ids, 'from-b']);
    expect(b.net.sent.slice(sent).filter((one) => !['list', 'download'].includes(one.op))).toEqual(
      [],
    );
    expect(await uploadedIds(world.drive, b)).toEqual(ids);
    expect(safetyFiles(world.drive)).toEqual([]);

    await b.restart();
    expect(noticeKinds(b)).toEqual(['brake']);
  });

  it('Apply removes and gives safety-saved', async () => {
    const { b, kept } = await removedElsewhere(world, 22, 21);
    await b.check();

    expect(await b.database.sync.applyDeletions()).toEqual({ kind: 'done' });
    await b.quiet();

    expect(await entryIds(b)).toEqual(kept);
    const safety = safetyFiles(world.drive);
    expect(safety.map((file) => file.properties['reason'])).toEqual(['brake']);
    expect(b.status().notices).toEqual([{ kind: 'safety-saved', safetyId: safety[0]?.id }]);
  });

  it('Keep them brings a Budget back on both Devices with its Category Limit', async () => {
    const budget = [
      budgetStatement(testBudget()),
      {
        sql: `INSERT INTO budget_category_limits
          (budget_id, category_id, limit_amount, updated_at)
          VALUES ('budget-1', 'cat-other-expense', 4500, 1000)`,
      },
    ];
    const ids = numbered(22);
    const a = await world.device({ seed: [...ids.map((id) => entryStatement(id)), ...budget] });
    const b = await world.device();
    b.net.setOffline(true);
    await a.save('entry:drop', [
      { sql: `DELETE FROM budget_category_limits` },
      { sql: `DELETE FROM budgets` },
      ...(
        [
          ['budgets', 'budget-1'],
          ['budget_category_limits', 'budget-1:cat-other-expense'],
          ...ids.map((id) => ['entries', id]),
        ] as const
      ).map(([tableName, rowId]) =>
        insertMarkerStatement({
          id: `m-${rowId ?? ''}`,
          tableName: tableName as 'entries',
          rowId: rowId ?? '',
          deletedAt: utcMillis(5000),
        }),
      ),
      { sql: 'DELETE FROM entries' },
    ]);
    await a.quiet();
    b.net.setOffline(false);
    await b.check();
    expect(noticeKinds(b)).toEqual(['brake']);

    expect(await b.database.sync.keepItems()).toEqual({ kind: 'done' });
    await world.settle();

    for (const device of [a, b]) {
      expect(await entryIds(device)).toEqual(ids);
      expect(await device.query('SELECT id FROM budgets')).toEqual([{ id: 'budget-1' }]);
      expect(await device.query('SELECT limit_amount FROM budget_category_limits')).toEqual([
        { limit_amount: 4500 },
      ]);
    }
  });
});
