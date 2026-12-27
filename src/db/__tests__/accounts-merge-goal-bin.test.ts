// @vitest-environment node
import { type AccountId, type Entry, type EntryId, type MinorUnits, utcMillis } from '@/domain';
import { beforeEach, describe, expect, it } from 'vitest';

import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import { createEntryStatement } from '../repositories/entries-repository';
import { planDeleteGoal } from '../repositories/goal-delete-repository';
import { getGoal } from '../repositories/goals-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import type { Database } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { markerRows, openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';

const aid = (id: string) => id as AccountId;
const source = testAccount({ id: aid('src'), name: 'Old' });
const target = testAccount({ id: aid('dst'), name: 'Main' });
const third = testAccount({ id: aid('third'), name: 'Savings' });
const goal = testGoal();
const linked = { goalId: goal.id, status: 'scheduled' } as const;

const toTarget = testTransfer('a', source.id, target.id, linked);
const toSource = testTransfer('b', target.id, source.id, linked);
const toThird = testTransfer('c', source.id, third.id, linked);
const deposit = testEntry({
  ...linked,
  id: 'deposit' as EntryId,
  accountId: source.id,
  direction: 'inflow',
});
const onTarget = testEntry({ ...linked, id: 'on-target' as EntryId, accountId: target.id });

let database: Database;
beforeEach(async () => {
  database = await openBinDatabase();
  await writeBin(database, [...[source, target, third].map(accountStatement), goalStatement(goal)]);
});

/** Saves the rows, then deletes the Goal the way the app does. */
async function deleteGoalWith(rows: readonly Entry[]) {
  await writeBin(database, rows.map(createEntryStatement));
  const statements = await planDeleteGoal(database.client, goal.id, utcMillis(5000), 'g1');
  if (statements === null) throw new Error('no Goal');
  await writeBin(database, statements);
}

const planMergeNow = (at = 9000) =>
  mergeAccountStatements(database.client, source, target, utcMillis(at));

const goalItem = async () => {
  const item = (await listAllBinItems(database.client)).find((one) => one.itemType === 'goal');
  if (item === undefined) throw new Error('no Goal item');
  return item;
};

async function restoreGoal(itemId: string) {
  const restored = await planRestoreItem(database.client, itemId, utcMillis(9900));
  await writeBin(database, restored.statements);
  return restored.outcome.kind;
}

const liveRows = () =>
  database.client.query<{ id: string; account_id: string; goal_id: string | null }>(
    'SELECT id, account_id, goal_id FROM entries ORDER BY id',
  );

const balances = async () =>
  Object.fromEntries(
    (
      await database.client.query<{ account_id: string; total: number }>(
        `SELECT account_id, SUM(CASE direction WHEN 'inflow' THEN amount ELSE -amount END) AS total
          FROM entries WHERE status = 'posted' GROUP BY account_id`,
      )
    ).map((row) => [row.account_id, row.total]),
  );

describe('Account merge and a deleted Goal with a Transfer between the two Accounts', () => {
  it('drops that Transfer, either way round, and brings the rest back on the target', async () => {
    // A plain Entry on both Accounts: neither has a Transfer group, and that is not a match.
    await deleteGoalWith([...toTarget, ...toSource, ...toThird, deposit, onTarget]);
    await writeBin(database, await planMergeNow());

    const item = await goalItem();
    expect(item.title).toBe(goal.name);
    expect([...item.accountIds].sort()).toEqual(['dst', 'third']);

    expect(await restoreGoal(item.id)).toBe('restored');
    expect(await getGoal(database.client, goal.id)).not.toBeNull();
    expect(await liveRows()).toEqual([
      { id: 'c-in', account_id: 'third', goal_id: goal.id },
      { id: 'c-out', account_id: 'dst', goal_id: goal.id },
      { id: 'deposit', account_id: 'dst', goal_id: goal.id },
      { id: 'on-target', account_id: 'dst', goal_id: goal.id },
    ]);
    // Pressed twice: the item is gone.
    expect(await restoreGoal(item.id)).toBe('gone');
  });

  it('keeps a Delete Marker for each dropped half, before and after Restore', async () => {
    await deleteGoalWith([...toTarget, ...toSource, deposit]);
    const dropped = ['a-in', 'a-out', 'b-in', 'b-out'];
    const kept = async () => (await markerRows(database, 'entries')).map((row) => row.row_id);

    await writeBin(database, await planMergeNow());
    expect(await kept()).toEqual([...dropped, 'deposit']);
    await restoreGoal((await goalItem()).id);
    expect(await kept()).toEqual(expect.arrayContaining(dropped));
    expect((await liveRows()).map((row) => row.id)).toEqual(['deposit']);
  });

  it('leaves the Goal alone in its item when that Transfer was all it had', async () => {
    await deleteGoalWith(toTarget);
    await writeBin(database, await planMergeNow());

    const item = await goalItem();
    expect(item).toMatchObject({
      title: goal.name,
      amountMinor: goal.targetAmount,
      accountIds: [],
      categoryIds: [],
      bookIds: [],
      payload: { type: 'goal', goal, entries: [] },
    });
    expect(await restoreGoal(item.id)).toBe('restored');
    expect(await liveRows()).toEqual([]);
    expect(await getGoal(database.client, goal.id)).not.toBeNull();
  });

  it('counts right: Posted Transfers between the two go, every Balance adds up', async () => {
    const posted = { goalId: goal.id, amount: 700 as MinorUnits };
    await deleteGoalWith([
      ...toTarget,
      ...testTransfer('p', source.id, target.id, posted),
      ...testTransfer('q', source.id, third.id, posted),
    ]);
    expect(await balances()).toEqual({ src: -1400, dst: 700, third: 700 });

    await writeBin(database, await planMergeNow());
    expect(await balances()).toEqual({ dst: -700, third: 700 });
    await restoreGoal((await goalItem()).id);
    expect(await balances()).toEqual({ dst: -700, third: 700 });
    expect((await liveRows()).map((row) => row.id)).toEqual(['q-in', 'q-out']);
  });

  it('ends the same when the same merge is written twice, and plans nothing once it is saved', async () => {
    await deleteGoalWith([...toTarget, ...toThird]);
    const statements = await planMergeNow();
    await writeBin(database, statements);
    const [payload, rows] = [(await goalItem()).payload, await liveRows()];

    await writeBin(database, statements);
    expect((await goalItem()).payload).toEqual(payload);
    expect(await liveRows()).toEqual(rows);
    expect(await planMergeNow(9500)).toEqual([]);
  });

  it('leaves the item as it was when the database refuses the merge', async () => {
    await deleteGoalWith([...toTarget, deposit]);
    const before = await goalItem();
    const result = await writeBin(database, [...(await planMergeNow()), accountStatement(target)]);
    expect(result.saved).toBe(false);
    expect(await goalItem()).toEqual(before);
  });
});
