// @vitest-environment node
import { buildDeleteBundle, type EntryId, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  deleteGoalStatements,
  listGoalScheduledEntries,
} from '../repositories/goal-delete-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { getGoal } from '../repositories/goals-repository';
import { restoreStatements } from '../repositories/recently-deleted-restore';
import { heldBack, rowExists } from '../repositories/guarded-delete-statements';
import { getBinItem, listAllBinItems } from '../repositories/recently-deleted-repository';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const goal = testGoal();
const entry = (id: string, over = {}) =>
  testEntry({ id: id as EntryId, goalId: goal.id, accountId: null, ...over });
const scheduled = entry('sch', { status: 'scheduled' });
const other = entry('other', { status: 'scheduled', goalId: 'elsewhere' });

async function open() {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    goalStatement(goal),
    ...[scheduled, entry('pos'), entry('skp', { status: 'skipped' }), other].map(
      createEntryStatement,
    ),
  ]);
}

const goalIdOf = async (id: string) => (await getEntry(client, id as EntryId))?.goalId ?? 'gone';

describe('Goal delete (stories 43 to 45)', () => {
  it('takes the Goal and its Scheduled Entries; Posted and Skipped keep the link', async () => {
    await open();
    const found = await listGoalScheduledEntries(client, goal.id);
    expect(found.map((e) => e.id)).toEqual(['sch']);

    await client.transaction(deleteGoalStatements(goal, found, utcMillis(9000), 'g1'));

    expect(await getGoal(client, goal.id)).toBeNull();
    expect(await goalIdOf('sch')).toBe('gone');
    expect(await goalIdOf('pos')).toBe(goal.id);
    expect(await goalIdOf('skp')).toBe(goal.id);
    expect(await goalIdOf('other')).toBe('elsewhere');
    expect((await listAllBinItems(client)).map((item) => item.id)).toEqual(['g1:goal-1']);
    expect(await heldBack(client, 'goals', goal.id, 'g1:goal-1')).toBe(false);
  });

  it('writes nothing when the Goal is already gone', async () => {
    await open();
    await client.transaction(deleteGoalStatements(goal, [scheduled], utcMillis(9000), 'g1'));
    await client.transaction(deleteGoalStatements(goal, [scheduled], utcMillis(9500), 'g2'));
    expect((await listAllBinItems(client)).map((item) => item.id)).toEqual(['g1:goal-1']);
  });

  it('holds back when a Scheduled Entry was linked after the read', async () => {
    await open();
    await client.transaction(deleteGoalStatements(goal, [], utcMillis(9000), 'g1'));
    expect(await rowExists(client, 'goals', goal.id)).toBe(true);
    expect(await goalIdOf('sch')).toBe(goal.id);
    expect(await listAllBinItems(client)).toEqual([]);
    expect(await heldBack(client, 'goals', goal.id, 'g1:goal-1')).toBe(true);
  });

  it('holds back when an Entry read as Scheduled was posted since', async () => {
    await open();
    await client.transaction([
      { sql: "UPDATE entries SET status = 'posted' WHERE id = ?", params: ['sch'] },
    ]);
    await client.transaction(deleteGoalStatements(goal, [scheduled], utcMillis(9000), 'g1'));
    expect(await rowExists(client, 'goals', goal.id)).toBe(true);
    expect(await goalIdOf('sch')).toBe(goal.id);
    expect(await listAllBinItems(client)).toEqual([]);
  });

  it('Undo brings the Goal and its Scheduled Entries back (story 45)', async () => {
    await open();
    await client.transaction(deleteGoalStatements(goal, [scheduled], utcMillis(9000), 'g1'));
    const item = await getBinItem(client, 'g1:goal-1');
    if (item === null) throw new Error('not binned');

    await client.transaction(restoreStatements(item, utcMillis(9100)));

    expect(await rowExists(client, 'goals', goal.id)).toBe(true);
    expect(await goalIdOf('sch')).toBe(goal.id);
    expect(await getBinItem(client, 'g1:goal-1')).toBeNull();
  });

  it('holds back when the Goal is live but its bin item is missing', async () => {
    await open();
    expect(await heldBack(client, 'goals', goal.id, 'g1:goal-1')).toBe(true);
    // the bundle statements are the shared guarded ones: same item id as a plain bundle
    const bundle = buildDeleteBundle([{ type: 'goal', goal, entries: [] }], utcMillis(1), 'g1');
    expect(bundle.items[0]?.id).toBe('g1:goal-1');
  });
});
