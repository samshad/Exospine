// @vitest-environment node
import { type AccountId, type CategoryId, type Entry, type GoalId } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  getGoal,
  goalEntryCount,
  goalSavedTotals,
  lastContribution,
  listArchivedGoals,
  listGoalEntriesPage,
  listGoalEntryKeys,
  listGoals,
} from '../repositories/goals-repository';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { made, openLedger, transferHalves } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const gid = (text: string) => text as GoalId;
const account = (text: string) => text as AccountId;
const GOAL = testGoal({ id: gid('g1') });
const linked = (key: string, date: string, over: Partial<Entry> = {}) =>
  made(key, date, { goalId: 'g1', direction: 'inflow', ...over });

async function open(entries: readonly Entry[] = [], ...goals: ReturnType<typeof testGoal>[]) {
  client = await openLedger(entries);
  await client.transaction(goals.map(goalStatement));
}

describe('goal lists', () => {
  it('lists by sort order, then name, whatever the pin; archived only in listArchivedGoals', async () => {
    await open(
      [],
      testGoal({ id: gid('a'), name: 'Beta', isPinned: false, sortOrder: 0 }),
      testGoal({ id: gid('b'), name: 'Alpha', isPinned: false, sortOrder: 0 }),
      testGoal({ id: gid('c'), name: 'Late', isPinned: false, sortOrder: 1 }),
      testGoal({ id: gid('d'), name: 'Pinned', isPinned: true, sortOrder: 9 }),
      testGoal({ id: gid('e'), name: 'Old', isArchived: true }),
    );
    expect((await listGoals(client)).map((g) => g.id)).toEqual(['b', 'a', 'c', 'd']);
    expect((await listArchivedGoals(client)).map((g) => g.id)).toEqual(['e']);
  });

  it('reads one Goal, open or archived, and null for a missing one', async () => {
    await open([], GOAL, testGoal({ id: gid('old'), isArchived: true, name: 'Old' }));
    expect(await getGoal(client, gid('g1'))).toEqual(GOAL);
    expect((await getGoal(client, gid('old')))?.isArchived).toBe(true);
    expect(await getGoal(client, gid('nope'))).toBeNull();
  });
});

describe('goalSavedTotals', () => {
  it('adds Posted inflows and subtracts a Withdrawal', async () => {
    await open(
      [
        linked('in1', '2026-12-01', { amount: 5000 as Entry['amount'] }),
        linked('in2', '2026-12-02', { amount: 2000 as Entry['amount'] }),
        linked('out', '2026-12-03', { direction: 'outflow', amount: 1500 as Entry['amount'] }),
      ],
      GOAL,
    );
    expect(await goalSavedTotals(client, GOAL)).toEqual({ saved: 5500 });
  });

  it('is zero with nothing linked', async () => {
    await open([], GOAL);
    expect(await goalSavedTotals(client, GOAL)).toEqual({ saved: 0 });
  });
});

describe('lastContribution', () => {
  it('is null with no Contribution, and ignores Withdrawals, Scheduled and Skipped', async () => {
    await open(
      [
        linked('w', '2026-12-05', { direction: 'outflow' }),
        linked('s', '2026-12-06', { status: 'scheduled' }),
        linked('k', '2026-12-07', { status: 'skipped' }),
      ],
      GOAL,
    );
    expect(await lastContribution(client, gid('g1'))).toBeNull();
  });

  it('returns the newest Posted Entry as its Account and Categories, never an amount', async () => {
    await open(
      [
        linked('old', '2026-12-01', { accountId: account('a-old') }),
        linked('new', '2026-12-09', {
          accountId: account('a-new'),
          categoryId: 'cat-groceries' as CategoryId,
        }),
        linked('later-withdrawal', '2026-12-12', { direction: 'outflow' }),
      ],
      GOAL,
    );
    expect(await lastContribution(client, gid('g1'))).toEqual({
      kind: 'entry',
      accountId: 'a-new',
      categoryId: 'cat-groceries',
      subcategoryId: null,
    });
  });

  it('returns a Transfer as its two Accounts, the incoming half being the destination', async () => {
    await open(
      [
        linked('old', '2026-12-01'),
        ...transferHalves('tg', '2026-12-10', { goalId: 'g1' }).map((half) => ({
          ...half,
          accountId: account(half.direction === 'inflow' ? 'savings' : 'cash'),
        })),
      ],
      GOAL,
    );
    expect(await lastContribution(client, gid('g1'))).toEqual({
      kind: 'transfer',
      fromId: 'cash',
      toId: 'savings',
    });
  });
});

describe('linked Entries', () => {
  const ledger = () => [
    linked('a', '2026-12-01'),
    linked('b', '2026-12-03', { status: 'scheduled' }),
    linked('c', '2026-12-02', { direction: 'outflow', status: 'skipped' }),
    ...transferHalves('tg', '2026-12-05', { goalId: 'g1' }),
    made('other', '2026-12-06', { goalId: 'g2' }),
    made('unlinked', '2026-12-07'),
  ];

  it('lists every linked Entry newest first, a Transfer once by its incoming half', async () => {
    await open(ledger(), GOAL);
    const page = await listGoalEntriesPage(client, gid('g1'), null);
    expect(page.entries.map((e) => e.id)).toEqual(['tg-in', 'b', 'c', 'a']);
    expect(page.next).toBeNull();
  });

  it('counts the same Entries the list shows', async () => {
    await open(ledger(), GOAL);
    expect(await goalEntryCount(client, gid('g1'))).toBe(4);
    expect(await goalEntryCount(client, gid('none'))).toBe(0);
  });

  it('gives the selection keys of every linked Entry, a Transfer once (story 28)', async () => {
    await open(ledger(), GOAL);
    const refs = await listGoalEntryKeys(client, gid('g1'));
    expect(refs).toEqual([
      { id: 'tg-in', kind: 'transfer', transferGroup: 'tg' },
      { id: 'b', kind: 'standard', transferGroup: null },
      { id: 'c', kind: 'standard', transferGroup: null },
      { id: 'a', kind: 'standard', transferGroup: null },
    ]);
  });

  it('pages by keyset past 200 Entries without losing or repeating one', async () => {
    const many = Array.from({ length: 205 }, (_, i) =>
      linked(`e${String(i).padStart(3, '0')}`, '2026-12-01'),
    );
    await open(many, GOAL);
    const first = await listGoalEntriesPage(client, gid('g1'), null);
    expect(first.entries).toHaveLength(200);
    expect(first.next).not.toBeNull();
    const second = await listGoalEntriesPage(client, gid('g1'), first.next);
    expect(second.entries).toHaveLength(5);
    expect(new Set([...first.entries, ...second.entries].map((e) => e.id)).size).toBe(205);
    expect(await goalEntryCount(client, gid('g1'))).toBe(205);
  });
});

describe('a goal_id that names no Goal', () => {
  it('is read as no Goal: no Goal lists it, none counts it, a real Goal ignores it', async () => {
    await open(
      [
        linked('mine', '2026-12-01'),
        made('ghost', '2026-12-02', { goalId: 'gone', direction: 'inflow' }),
      ],
      GOAL,
    );
    expect((await listGoals(client)).map((g) => g.id)).toEqual(['g1']);
    expect(await getGoal(client, gid('gone'))).toBeNull();
    expect(await goalEntryCount(client, gid('g1'))).toBe(1);
    expect((await listGoalEntriesPage(client, gid('g1'), null)).entries.map((e) => e.id)).toEqual([
      'mine',
    ]);
  });
});
