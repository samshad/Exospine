// @vitest-environment node
/** #704: money taken back out of a Goal by Transfer lowers Saved. Both Transfers as the app writes them today. */
import {
  type AccountId,
  ALL_BOOKS_SCOPE,
  type CivilDate,
  type Entry,
  type EntryId,
  type GoalId,
  goalReached,
  goalSaved,
  type MinorUnits,
  planResolution,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { goalReachedCheck } from '../hooks/goal-reached-check';
import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import { goalSavedTotals } from '../repositories/goals-repository';
import { monthTotalGroups } from '../repositories/month-totals-query';
import { testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { made, openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const CHEQUING = 'chq' as AccountId;
const SAVINGS = 'sav' as AccountId;
const day = (text: string) => text as CivilDate;
const amount = (n: number) => n as MinorUnits;
/** Target 5,200.00. */
const GOAL = testGoal({ id: 'g1' as GoalId, targetAmount: amount(520000) });

const PUT_IN = testTransfer('in', CHEQUING, SAVINGS, {
  goalId: 'g1',
  amount: amount(500000),
  occurredOn: day('2026-12-01'),
});
const TAKEN_OUT = testTransfer('back', SAVINGS, CHEQUING, {
  goalId: 'g1',
  goalTakesOut: true,
  amount: amount(50000),
  occurredOn: day('2026-12-05'),
});
const LEDGER = [...PUT_IN, ...TAKEN_OUT];

async function open(entries: readonly Entry[]) {
  client = await openLedger(entries);
  await client.transaction([goalStatement(GOAL)]);
}

describe('5,000.00 saved by Transfer, then 500.00 taken back out by Transfer', () => {
  it('leaves both Accounts right, with no income and no expense', async () => {
    await open(LEDGER);
    const on = day('2026-12-31');
    expect(await getAccountBalanceOn(client, SAVINGS, on)).toBe(450000);
    expect(await getAccountBalanceOn(client, CHEQUING, on)).toBe(-450000);
    const range = { from: day('2026-12-01'), to: on };
    const groups = await monthTotalGroups(client, range, ALL_BOOKS_SCOPE);
    expect(groups.filter((group) => group.kind !== 'transfer')).toEqual([]);
  });

  it('leaves 4,500.00 saved in TypeScript', async () => {
    await open([]);
    expect(goalSaved(GOAL, LEDGER)).toBe(450000);
  });

  it('leaves 4,500.00 saved in SQL', async () => {
    await open(LEDGER);
    expect((await goalSavedTotals(client, GOAL)).saved).toBe(450000);
  });

  it('does not make the Goal Reached', async () => {
    await open(LEDGER);
    expect(goalReached(GOAL, (await goalSavedTotals(client, GOAL)).saved)).toBe(false);
  });

  it('keeps a repeating Contribution with no end date going', async () => {
    await open(LEDGER);
    // 100.00 more makes 4,600.00: still short of 5,200.00.
    const row = made('monthly', '2026-12-10', {
      goalId: 'g1',
      direction: 'inflow',
      amount: amount(10000),
      status: 'scheduled',
      scheduleKind: 'repeating',
      repeatEvery: 1,
      repeatUnit: 'monthly',
      dueOn: day('2026-12-10'),
      seriesId: 's',
      seriesDay: 10,
    });
    const plan = planResolution([row], {
      action: 'pay',
      paidOn: day('2026-12-10'),
      amount: null,
      fromNowOn: false,
      nextIds: ['next' as EntryId],
      nextGroup: null,
      now: utcMillis(1),
      goalReached: await goalReachedCheck(client, ['g1']),
    });
    expect(plan.next.map((next) => next.dueOn)).toEqual(['2027-01-10']);
  });
});
