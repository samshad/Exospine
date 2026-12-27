// @vitest-environment node
/** #704: which half of a linked Transfer a Goal lists, counts and sums. A Loan's list stays as it was. */
import { type Entry, type GoalId, goalSaved, type MinorUnits } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  goalEntryCount,
  goalSavedTotals,
  lastContribution,
  listGoalEntriesPage,
  listGoalEntryKeys,
} from '../repositories/goals-repository';
import { linkedEntriesWhere } from '../repositories/linked-entries';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { made, openLedger, transferHalves } from './overview-fixture';

let client: DbClient | null = null;
afterEach(async () => {
  await client?.close();
  client = null;
});

const GOAL = testGoal({ id: 'g1' as GoalId });
const amount = (n: number) => n as MinorUnits;
const PUT_IN = transferHalves('in', '2026-12-01', { goalId: 'g1', amount: amount(5000) });
const TAKEN_OUT = transferHalves('back', '2026-12-05', {
  goalId: 'g1',
  goalTakesOut: true,
  amount: amount(500),
});

async function open(entries: readonly Entry[]): Promise<DbClient> {
  client = await openLedger(entries);
  await client.transaction([goalStatement(GOAL)]);
  return client;
}

const listed = async (db: DbClient) =>
  (await listGoalEntriesPage(db, GOAL.id, null)).entries.map((entry) => entry.id);

describe('the list of a Loan', () => {
  it('asks for the incoming half of a Transfer, whatever the Goal answer says', () => {
    expect(linkedEntriesWhere('loan_id', 'l1')).toEqual({
      sql: "(e.loan_id = ? AND (e.kind <> 'transfer' OR e.direction = 'inflow'))",
      params: ['l1'],
    });
  });
});

describe('a Goal with money put in and taken out by Transfer', () => {
  it('lists the outgoing half of the take-out, each Transfer once', async () => {
    const db = await open([...PUT_IN, ...TAKEN_OUT]);
    expect(await listed(db)).toEqual(['back-out', 'in-in']);
    expect(await goalEntryCount(db, GOAL.id)).toBe(2);
    expect((await listGoalEntryKeys(db, GOAL.id)).map((key) => key.id)).toEqual([
      'back-out',
      'in-in',
    ]);
  });

  it('copies nothing from a take-out into the next Contribution', async () => {
    const db = await open([...PUT_IN, ...TAKEN_OUT]);
    expect(await lastContribution(db, GOAL.id)).toEqual({
      kind: 'transfer',
      fromId: PUT_IN[0]?.accountId,
      toId: PUT_IN[1]?.accountId,
    });
  });

  it('has no last Contribution when the only Transfer takes out', async () => {
    expect(await lastContribution(await open(TAKEN_OUT), GOAL.id)).toBeNull();
  });

  it('counts an old row with the Goal on its outgoing half only as 0 and does not list it', async () => {
    const old = transferHalves('old', '2026-12-05', { amount: amount(700) }).map((half) =>
      half.direction === 'outflow' ? { ...half, goalId: 'g1' } : half,
    );
    const db = await open(old);
    expect((await goalSavedTotals(db, GOAL)).saved).toBe(0);
    expect(goalSaved(GOAL, old)).toBe(0);
    expect(await listed(db)).toEqual([]);
    expect(await goalEntryCount(db, GOAL.id)).toBe(0);
  });

  it('reads a 2 in the column as "Add to goal" in SQL as in TypeScript', async () => {
    const db = await open(TAKEN_OUT);
    await db.transaction([{ sql: 'UPDATE entries SET goal_takes_out = 2', params: [] }]);
    const { entries } = await listGoalEntriesPage(db, GOAL.id, null);
    expect(entries.map((entry) => entry.id)).toEqual(['back-in']);
    expect(entries[0]?.goalTakesOut).toBe(false);
    expect((await goalSavedTotals(db, GOAL)).saved).toBe(500);
    expect(goalSaved(GOAL, entries)).toBe(500);
    expect(await lastContribution(db, GOAL.id)).not.toBeNull();
  });

  it('ignores the answer on an Entry that is not a Transfer', async () => {
    const entries = [
      made('dep', '2026-12-05', {
        goalId: 'g1',
        goalTakesOut: true,
        direction: 'inflow',
        amount: amount(900),
      }),
    ];
    const db = await open(entries);
    expect((await goalSavedTotals(db, GOAL)).saved).toBe(900);
    expect(goalSaved(GOAL, entries)).toBe(900);
    expect(await listed(db)).toEqual(['dep']);
  });
});
