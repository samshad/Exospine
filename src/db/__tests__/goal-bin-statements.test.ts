// @vitest-environment node
import { buildDeleteBundle, type EntryId, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { payloadFromJson, payloadToJson } from '../repositories/recently-deleted-payload';
import { deleteBundleStatements, getBinItem } from '../repositories/recently-deleted-repository';
import { getGoal } from '../repositories/goals-repository';
import {
  deleteForeverStatements,
  restoreStatements,
} from '../repositories/recently-deleted-restore';
import { migrate } from '../schema/migrate';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { removeRowsStatements } from '../repositories/recently-deleted-statements';
import { countCustomCurrencyUsage } from '../repositories/custom-currency-repository';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const goal = testGoal();
const entry = (id: string, over = {}) =>
  testEntry({ id: id as EntryId, goalId: goal.id, accountId: null, ...over });
const scheduled = entry('sch', { status: 'scheduled' });
const posted = entry('pos');
const skipped = entry('skp', { status: 'skipped' });

async function open() {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    goalStatement(goal),
    ...[scheduled, posted, skipped].map(createEntryStatement),
  ]);
}

/** Deletes the Goal with its Scheduled Entry into the bin, as C5 will. */
async function deleteGoal() {
  const bundle = buildDeleteBundle(
    [{ type: 'goal', goal, entries: [scheduled] }],
    utcMillis(9000),
    'g1',
  );
  await client.transaction(deleteBundleStatements(bundle));
  const item = await getBinItem(client, 'g1:goal-1');
  if (item === null) throw new Error('not binned');
  return item;
}

const goalIdOf = async (id: string) => {
  const found = await getEntry(client, id as EntryId);
  return found === null ? 'gone' : found.goalId;
};

describe('Goal bin payload', () => {
  it('round trips through rows_json', async () => {
    await open();
    const item = await deleteGoal();
    expect(item.payload).toMatchObject({ type: 'goal', goal });
    const again = payloadFromJson(payloadToJson(item.payload));
    expect(again).toEqual(item.payload);
    expect(payloadFromJson('{"type":"goal","goal":{"id":1},"rows":[]}')).toBeNull();
    expect(payloadFromJson('{"type":"goal","goal":null,"rows":[]}')).toBeNull();
  });
});

describe('Goal bin rows', () => {
  it('removes the Goal and its Scheduled Entries, and keeps Posted and Skipped linked', async () => {
    await open();
    await deleteGoal();
    expect(await getGoal(client, goal.id)).toBeNull();
    expect(await getEntry(client, 'sch' as EntryId)).toBeNull();
    expect(await goalIdOf('pos')).toBe(goal.id);
    expect(await goalIdOf('skp')).toBe(goal.id);
  });

  it('restores the Goal and its Entries as stored, once', async () => {
    await open();
    const item = await deleteGoal();
    await client.transaction(restoreStatements(item, utcMillis(20000)));
    expect(await getGoal(client, goal.id)).toMatchObject({ name: 'Holiday', targetAmount: 100000 });
    expect(await goalIdOf('sch')).toBe(goal.id);
    expect(await goalIdOf('pos')).toBe(goal.id);
    expect(await getBinItem(client, item.id)).toBeNull();
  });

  it('puts nothing back once the bin row is gone', async () => {
    await open();
    const item = await deleteGoal();
    await client.transaction(deleteForeverStatements(item, utcMillis(20000)));
    await client.transaction(
      restoreStatements(item, utcMillis(21000)).filter((s) => !s.sql.includes('UPDATE entries')),
    );
    expect(await getGoal(client, goal.id)).toBeNull();
    expect(await getEntry(client, 'sch' as EntryId)).toBeNull();
  });

  it('keeps a live Goal with the same id instead of writing over it', async () => {
    await open();
    const item = await deleteGoal();
    await client.transaction([goalStatement({ ...goal, name: 'Back by sync' })]);
    await client.transaction(restoreStatements(item, utcMillis(20000)));
    expect(await getGoal(client, goal.id)).toMatchObject({ name: 'Back by sync' });
    expect(await getBinItem(client, item.id)).toBeNull();
  });

  it('lists the Goal row first and each Entry after it', async () => {
    await open();
    const item = await deleteGoal();
    const sqls = removeRowsStatements(item).map((s) => s.sql);
    expect(sqls).toEqual(['DELETE FROM goals WHERE id = ?', 'DELETE FROM entries WHERE id = ?']);
  });
});

describe('Delete forever and a gone Goal link (story 46)', () => {
  it('unlinks every Entry still linked', async () => {
    await open();
    const item = await deleteGoal();
    await client.transaction(deleteForeverStatements(item, utcMillis(20000)));
    expect(await goalIdOf('pos')).toBeNull();
    expect(await goalIdOf('skp')).toBeNull();
    expect(await getBinItem(client, item.id)).toBeNull();
  });

  it('clears the link of an Entry restored after its Goal is gone for good', async () => {
    await open();
    const item = await deleteGoal();
    await client.transaction(deleteForeverStatements(item, utcMillis(20000)));
    const lone = entry('lone', { status: 'scheduled' });
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry: lone, categoryName: null }],
      utcMillis(30000),
      'g2',
    );
    await client.transaction(deleteBundleStatements(bundle));
    const binned = await getBinItem(client, 'g2:lone');
    if (binned === null) throw new Error('not binned');
    await client.transaction(restoreStatements(binned, utcMillis(40000)));
    expect(await goalIdOf('lone')).toBeNull();
  });

  it('keeps the link of an Entry restored while its Goal is in Recently Deleted', async () => {
    await open();
    await deleteGoal();
    const lone = entry('lone', { status: 'scheduled' });
    await client.transaction([createEntryStatement(lone)]);
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry: lone, categoryName: null }],
      utcMillis(30000),
      'g2',
    );
    await client.transaction(deleteBundleStatements(bundle));
    const binned = await getBinItem(client, 'g2:lone');
    if (binned === null) throw new Error('not binned');
    await client.transaction(restoreStatements(binned, utcMillis(40000)));
    expect(await goalIdOf('lone')).toBe(goal.id);
  });
});

describe('Custom currency usage', () => {
  it('counts a binned Goal once, by the Goal currency or an Entry currency', async () => {
    client = await createMemoryClient();
    await migrate(client);
    const usd = testGoal({ currency: 'USD' as never });
    const cad = entry('cad', { status: 'scheduled', goalId: usd.id });
    const bundle = buildDeleteBundle(
      [{ type: 'goal', goal: usd, entries: [cad] }],
      utcMillis(9000),
      'g1',
    );
    await client.transaction([goalStatement(usd), createEntryStatement(cad)]);
    await client.transaction(deleteBundleStatements(bundle));
    expect(await countCustomCurrencyUsage(client, 'USD' as never)).toBe(1);
    expect(await countCustomCurrencyUsage(client, 'CAD' as never)).toBe(1);
    expect(await countCustomCurrencyUsage(client, 'EUR' as never)).toBe(0);
  });
});
