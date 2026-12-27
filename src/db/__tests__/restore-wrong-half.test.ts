/** A Transfer half in Recently Deleted never joins a half that does not fit it (#700). */
import {
  type AccountId,
  buildDeleteBundle,
  type CurrencyCode,
  type Entry,
  type EntryId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { deleteGoalStatements } from '../repositories/goal-delete-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import {
  planRestoreGroup,
  planRestoreItem,
  restoreStatements,
} from '../repositories/recently-deleted-restore';
import { planUndoGroup } from '../repositories/recently-deleted-undo-group';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase } from '../testing/bin-fixture';
import { testEntry, testTransferHalf } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { createMemoryClient } from '../testing/memory-client';

const NOW = utcMillis(9_000_000);
const ITEM = 'g:tg';
const amount = (value: number) => value as MinorUnits;

const half = (id: string, direction: Entry['direction'], over: Partial<Entry> = {}) =>
  testTransferHalf({
    id: id as EntryId,
    direction,
    accountId: (direction === 'outflow' ? 'a' : 'b') as AccountId,
    amount: amount(1200),
    ...over,
  });

const LOST = half('lost', 'outflow');
const WRONG = half('live', 'inflow', { amount: amount(999) });
const FITS = half('live', 'inflow');
const SECOND = half('live-2', 'outflow');

/** `deleted` went to Recently Deleted; `live` came into its group afterwards. */
async function setup(
  deleted: readonly [Entry, ...Entry[]],
  live: readonly Entry[],
  also: readonly Entry[] = [],
) {
  const storage = await createMemoryClient();
  await openBinDatabase(() => Promise.resolve(storage));
  await storage.transaction(
    [
      ...['a', 'b'].map((id) => accountStatement(testAccount({ id: id as AccountId, name: id }))),
      ...[...deleted, ...also].map(createEntryStatement),
    ],
    { unchecked: true },
  );
  const target = { type: 'transfer', halves: deleted, fromName: 'a', toName: 'b' };
  const plain = also.map((entry) => ({ type: 'entry', entry, categoryName: null }));
  await storage.transaction(
    deleteBundleStatements(buildDeleteBundle([target, ...plain] as never, utcMillis(5000), 'g')),
  );
  if (live.length > 0) await storage.transaction(live.map(createEntryStatement));
  const group = () =>
    storage.query<{ id: string }>("SELECT id FROM entries WHERE transfer_group = 'tg' ORDER BY id");
  const bin = async () => (await listAllBinItems(storage)).map(({ id }) => id);
  return { storage, group, bin };
}

describe('a deleted half of 12.00 and a live half of 9.99 in the same Transfer', () => {
  it('Restore refuses it and leaves it in Recently Deleted', async () => {
    const { storage, group, bin } = await setup([LOST], [WRONG]);
    const plan = await planRestoreItem(storage, ITEM, NOW);
    await storage.transaction(plan.statements);
    expect(await group()).toEqual([{ id: 'live' }]);
    expect(await bin()).toEqual([ITEM]);
    expect(plan.outcome.kind).toBe('refused');
  });

  it('Restore all keeps it and counts it', async () => {
    const { storage, group } = await setup([LOST], [WRONG]);
    const plan = await planRestoreGroup(storage, 'g', NOW);
    await storage.transaction(plan.statements);
    expect(await group()).toEqual([{ id: 'live' }]);
    expect(plan).toMatchObject({ restored: 0, kept: 1 });
  });

  it('the Undo of the delete does not put it back', async () => {
    const { storage, group, bin } = await setup([LOST], [WRONG]);
    const undo = planUndoGroup(storage, 'g', NOW).then(({ statements }) =>
      storage.transaction(statements),
    );
    await expect(undo).rejects.toThrow('no longer match');
    expect(await group()).toEqual([{ id: 'live' }]);
    expect(await bin()).toEqual([ITEM]);
  });

  it('a wrong half that arrives between the check and the write holds the Restore back', async () => {
    const { storage, group, bin } = await setup([LOST], []);
    const plan = await planRestoreItem(storage, ITEM, NOW);
    await storage.transaction([createEntryStatement(WRONG)]);
    await storage.transaction(plan.statements).catch(() => undefined);
    expect(await group()).toEqual([{ id: 'live' }]);
    expect(await bin()).toEqual([ITEM]);
  });

  it('the Restore of a Goal does not bring its half into the group', async () => {
    const { storage, group } = await setup([half('other', 'outflow')], []);
    const goal = testGoal();
    const waiting = half('lost', 'outflow', { goalId: goal.id, status: 'scheduled' });
    await storage.transaction([goalStatement(goal), createEntryStatement(waiting)]);
    await storage.transaction(deleteGoalStatements(goal, [waiting], utcMillis(6000), 'goal'));
    await storage.transaction([createEntryStatement(WRONG)]);
    const item = (await listAllBinItems(storage)).find(({ itemType }) => itemType === 'goal');
    if (item === undefined) throw new Error('the Goal is not in Recently Deleted');
    await storage.transaction(restoreStatements(item, NOW)).catch(() => undefined);
    expect(await group()).toEqual([{ id: 'live' }]);
  });
});

describe('the other groups a deleted half can meet', () => {
  it('refuses a third half: the plan does not say restored', async () => {
    const { storage, group, bin } = await setup([LOST], [FITS, SECOND]);
    const plan = await planRestoreItem(storage, ITEM, NOW);
    await storage.transaction(plan.statements).catch(() => undefined);
    expect(await group()).toEqual([{ id: 'live' }, { id: 'live-2' }]);
    expect(await bin()).toEqual([ITEM]);
    expect(plan.outcome.kind).toBe('refused');
  });

  it('Restore all brings the others back and keeps two halves a live third does not fit', async () => {
    const other = testEntry({ id: 'plain' as EntryId, accountId: 'a' as AccountId });
    const third = half('live', 'inflow');
    const { storage, group } = await setup([LOST, half('lost-2', 'inflow')], [third], [other]);
    const plan = await planRestoreGroup(storage, 'g', NOW);
    await storage.transaction(plan.statements);
    expect(await group()).toEqual([{ id: 'live' }]);
    expect(plan).toMatchObject({ restored: 1, kept: 1 });
  });

  it('Restore all of two delete actions: the first half comes back, the other stays', async () => {
    const { storage, group, bin } = await setup([LOST], [WRONG]);
    const target = { type: 'transfer', halves: [WRONG], fromName: 'a', toName: 'b' } as const;
    await storage.transaction(
      deleteBundleStatements(buildDeleteBundle([target], utcMillis(6000), 'h')),
    );
    const first = await planRestoreGroup(storage, 'h', NOW);
    await storage.transaction(first.statements);
    const second = await planRestoreGroup(storage, 'g', NOW);
    await storage.transaction(second.statements);
    expect(first).toMatchObject({ restored: 1, kept: 0 });
    expect(second).toMatchObject({ restored: 0, kept: 1 });
    expect(await group()).toEqual([{ id: 'live' }]);
    expect(await bin()).toEqual([ITEM]);
  });

  it('the Restore of a Goal is refused, and Restore all counts only the Goal', async () => {
    const { storage, group } = await setup([half('other', 'outflow')], []);
    const goal = testGoal();
    const waiting = half('lost', 'outflow', { goalId: goal.id, status: 'scheduled' });
    await storage.transaction([goalStatement(goal), createEntryStatement(waiting)]);
    await storage.transaction(deleteGoalStatements(goal, [waiting], utcMillis(6000), 'goal'));
    await storage.transaction([createEntryStatement(WRONG)]);
    const item = (await listAllBinItems(storage)).find(({ itemType }) => itemType === 'goal');
    const plan = await planRestoreItem(storage, item?.id ?? '', NOW);
    expect(plan.outcome).toEqual({ kind: 'refused', check: { kind: 'transfer-mismatch' } });
    expect(await planRestoreGroup(storage, 'goal', NOW)).toMatchObject({ restored: 0, kept: 1 });
    expect(await group()).toEqual([{ id: 'live' }]);
  });

  it('joins a half that fits', async () => {
    const { storage, group } = await setup([LOST], [FITS]);
    const plan = await planRestoreItem(storage, ITEM, NOW);
    await storage.transaction(plan.statements);
    expect(await group()).toEqual([{ id: 'live' }, { id: 'lost' }]);
    expect(plan.outcome.kind).toBe('restored');
  });

  it('comes back alone when the group is empty', async () => {
    const { storage, group } = await setup([LOST], []);
    const plan = await planRestoreItem(storage, ITEM, NOW);
    await storage.transaction(plan.statements);
    expect(await group()).toEqual([{ id: 'lost' }]);
  });

  it('does not write a whole Transfer whose halves have two currencies (02 §4.4.6)', async () => {
    const usd = half('live', 'inflow', { amount: amount(999), currency: 'USD' as CurrencyCode });
    const { storage, group, bin } = await setup([LOST, usd], []);
    const plan = await planRestoreItem(storage, ITEM, NOW);
    await storage.transaction(plan.statements);
    expect(plan.outcome).toEqual({ kind: 'refused', check: { kind: 'transfer-mismatch' } });
    expect(await group()).toEqual([]);
    expect(await bin()).toEqual([ITEM]);
  });
});
