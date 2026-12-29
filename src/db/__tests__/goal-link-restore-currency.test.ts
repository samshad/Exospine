// @vitest-environment node
import {
  type AccountId,
  buildDeleteBundle,
  type CategoryId,
  type DeleteTarget,
  type Entry,
  type EntryId,
  utcMillis,
} from '@/domain';
import type { LostLinks } from '@/domain/recently-deleted/lost-link-text';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { bulkFieldStatements, undoBulkStatements } from '../repositories/bulk-statements';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { deleteGoalStatements } from '../repositories/goal-delete-repository';
import { planLinkChoice } from '../repositories/recently-deleted-link-restore';
import {
  deleteBundleStatements,
  getBinItem,
  getGroupItems,
} from '../repositories/recently-deleted-repository';
import {
  deleteForeverStatements,
  planRestoreGroup,
  planRestoreItem,
  restoreItemsStatements,
  undoableItems,
} from '../repositories/recently-deleted-restore';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { binEntry } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const goal = testGoal();
const NOW = utcMillis(9_000_000);
const FROM = 'from' as AccountId;
const TO = 'to' as AccountId;

const single = binEntry('e1', { accountId: null, goalId: goal.id });
const halves = testTransfer('tg', FROM, TO, { goalId: goal.id });
/** Stays live on the Goal: once the Goal is EUR, it is a CAD row stored wrong. */
const beside = binEntry('beside', { accountId: null, goalId: goal.id });

async function open(rows: readonly Entry[]) {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    goalStatement(goal),
    accountStatement(testAccount({ id: FROM, name: 'From' })),
    accountStatement(testAccount({ id: TO, name: 'To' })),
    ...[...rows, beside].map(createEntryStatement),
  ]);
}

/** Deletes `rows` into the bin as one action `g1`; returns the item ids. */
async function deleteRows(rows: readonly Entry[]) {
  const [first, second] = rows;
  if (first === undefined) throw new Error('no rows');
  const item: DeleteTarget =
    second === undefined
      ? { type: 'entry', entry: first, categoryName: null }
      : { type: 'transfer', halves: [first, second], fromName: 'From', toName: 'To' };
  await client.transaction(
    deleteBundleStatements(buildDeleteBundle([item], utcMillis(5000), 'g1')),
  );
  return (await getGroupItems(client, 'g1')).map(({ id }) => id);
}

const goalToEuro = () => client.transaction([{ sql: `UPDATE goals SET currency = 'EUR'` }]);
const read = (id: string) => getEntry(client, id as EntryId);
const goalsOf = (rows: readonly Entry[]) =>
  Promise.all(rows.map(async ({ id }) => (await read(id))?.goalId));

const restore = async (itemId: string, lost?: LostLinks) => {
  const { statements, outcome } = await planRestoreItem(client, itemId, NOW);
  expect(outcome).toStrictEqual(
    lost === undefined ? { kind: 'restored' } : { kind: 'restored', lost },
  );
  await client.transaction(statements);
};
/** The Goal of the rows no longer fits, so the Restore says so. */
const restoreUnfit = (itemId: string) => restore(itemId, { budget: 0, goal: 1 });
const undoDelete = async (itemId: string) => {
  const item = await getBinItem(client, itemId);
  const items = await undoableItems(client, item === null ? [] : [item]);
  await client.transaction(restoreItemsStatements(items, NOW));
};
const restoreAll = async () => {
  await client.transaction((await planRestoreGroup(client, 'g1', NOW)).statements);
};

describe('a restored Entry and a Goal whose currency changed (#700)', () => {
  it.each([
    { name: 'Restore of an Entry', rows: [single], back: restoreUnfit },
    { name: 'Restore of a Transfer', rows: halves, back: restoreUnfit },
    { name: 'Undo of a delete', rows: [single], back: undoDelete },
    { name: 'Restore all', rows: halves, back: restoreAll },
  ])('$name: back in CAD with no Goal', async ({ rows, back }) => {
    await open(rows);
    const [itemId = ''] = await deleteRows(rows);
    await goalToEuro();
    const wrong = await read('beside');
    await back(itemId);
    for (const { id } of rows) {
      expect(await read(id)).toMatchObject({ currency: 'CAD', goalId: null });
    }
    expect(await getBinItem(client, itemId)).toBeNull();
    expect(await read('beside')).toEqual(wrong);
  });

  it('a CAD Transfer restored while the EUR Goal is in the bin gets no link', async () => {
    await open(halves);
    const [itemId = ''] = await deleteRows(halves);
    await goalToEuro();
    await client.transaction(
      deleteGoalStatements({ ...goal, currency: 'EUR' as Entry['currency'] }, [], NOW, 'g2'),
    );
    const wrong = await read('beside');
    await restoreUnfit(itemId);
    expect(await read('beside')).toEqual(wrong);
    await restore('g2:goal-1');
    expect(await goalsOf(halves)).toEqual([null, null]);
  });

  it('Restore both in one currency keeps the link', async () => {
    await open([single]);
    const [itemId = ''] = await deleteRows([single]);
    await client.transaction(deleteGoalStatements(goal, [], utcMillis(6000), 'g2'));
    const { statements } = await planLinkChoice('goal', 'with', client, itemId, NOW);
    await client.transaction(statements);
    expect(await goalsOf([single, beside])).toEqual([goal.id, goal.id]);
  });
});

/** An Entry taken off the Goal, with its Category cleared in the same write. */
async function removeFromGoal() {
  const row = binEntry('e1', {
    accountId: null,
    goalId: goal.id,
    categoryId: 'cat-groceries' as CategoryId,
  });
  await open([row]);
  const { statements, written } = bulkFieldStatements(
    [row],
    { goal_id: null, category_id: null },
    utcMillis(5000),
  );
  await client.transaction(statements);
  return () =>
    client.transaction(undoBulkStatements({ actionId: 'a1', rows: written }, utcMillis(6000)));
}

describe('Undo of "Remove from this goal" (#700)', () => {
  it('links the Entry again while the Goal still has its currency', async () => {
    const undo = await removeFromGoal();
    await undo();
    expect(await read('e1')).toMatchObject({ goalId: goal.id, categoryId: 'cat-groceries' });
  });

  it('puts the other fields back with no Goal once the Goal is EUR', async () => {
    const undo = await removeFromGoal();
    await goalToEuro();
    const wrong = await read('beside');
    await undo();
    expect(await read('e1')).toMatchObject({ goalId: null, categoryId: 'cat-groceries' });
    expect(await read('beside')).toEqual(wrong);
  });

  it('leaves a row changed since then with its link and its values', async () => {
    const undo = await removeFromGoal();
    await goalToEuro();
    await client.transaction([
      {
        sql: `UPDATE entries SET goal_id = ?, title = 'Later', updated_at = updated_at + 10
          WHERE id = 'e1'`,
        params: [goal.id],
      },
    ]);
    const later = await read('e1');
    await undo();
    expect(await read('e1')).toEqual(later);
  });

  it('does not bring back the link to a Goal that is gone for good', async () => {
    const undo = await removeFromGoal();
    await client.transaction(deleteGoalStatements(goal, [], utcMillis(5500), 'g2'));
    const item = await getBinItem(client, 'g2:goal-1');
    if (item === null) throw new Error('not binned');
    await client.transaction(deleteForeverStatements(item, utcMillis(5600)));
    await undo();
    expect(await read('e1')).toMatchObject({ goalId: null, categoryId: 'cat-groceries' });
  });
});
