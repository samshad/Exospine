/** #704: paying a repeating Transfer that takes out of a Goal, one press, in a batch and by Auto-pay. */
import {
  type AccountId,
  type Entry,
  type EntryId,
  type GoalId,
  planResolution,
  RESOLUTION_FIELDS,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { useResolve } from '../hooks/use-resolution-writes';
import { createEntryStatement } from '../repositories/entries-repository';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import type { Database } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { binEntry, openBinDatabase } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { amountOf, bill, day, eid } from './schedule-fixtures';

const NOW = utcMillis(50_000);
const TODAY = day('2026-12-10');
const SAVINGS = testAccount({ id: 'savings' as AccountId, name: 'Savings' });

/** A 1000.00 Goal "g1" with `saved` already Posted into it, and the given rows. */
async function seeded(saved: number, rows: readonly Entry[]): Promise<Database> {
  const database = await openBinDatabase();
  const posted = binEntry('done', {
    goalId: 'g1',
    direction: 'inflow',
    amount: amountOf(saved),
    occurredOn: day('2026-06-01'),
  });
  const seed = await database.tracker.write('entry:seed-goal', [
    accountStatement(SAVINGS),
    goalStatement(testGoal({ id: 'g1' as GoalId })),
    ...[posted, ...rows].map(createEntryStatement),
    setAutoPaySettingStatement('repeating', true, NOW),
  ]);
  expect(seed.saved).toBe(true);
  return database;
}

/** A waiting monthly Transfer out of savings that takes out of the Goal. */
function takeOut(group: string, dueOn: string, amount: number): Entry[] {
  const [out, into] = testTransfer(group, SAVINGS.id, 'default' as typeof SAVINGS.id);
  return [out, into].map((half) =>
    bill(half.id, dueOn, {
      kind: 'transfer',
      categoryId: null,
      direction: half.direction,
      accountId: half.accountId,
      transferGroup: group,
      goalId: 'g1',
      goalTakesOut: true,
      amount: amountOf(amount),
      seriesId: group,
    }),
  );
}

const contribution = (id: string, dueOn: string, amount: number) =>
  bill(id, dueOn, { goalId: 'g1', direction: 'inflow', amount: amountOf(amount) });

const waitingDates = async (database: Database) =>
  (
    await database.client.query<{ due_on: string }>(
      "SELECT due_on FROM entries WHERE status = 'scheduled' ORDER BY due_on, id",
    )
  ).map((row) => row.due_on);

/** The stored answer of every waiting row: the next occurrence must still take out, on both halves. */
const waitingAnswers = async (database: Database) =>
  (
    await database.client.query<{ goal_takes_out: number }>(
      "SELECT goal_takes_out FROM entries WHERE status = 'scheduled' AND goal_id = 'g1'",
    )
  ).map((row) => row.goal_takes_out);

/** Pays each group in one write, as one press (one group) or a batch does. */
async function pay(database: Database, ...groups: (readonly Entry[])[]) {
  const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(database) });
  const plans = groups.map((rows, index) =>
    planResolution(rows, {
      action: 'pay',
      paidOn: day('2026-12-06'),
      amount: null,
      fromNowOn: false,
      nextIds: rows.map((_, half): EntryId => eid(`n${String(index)}-${String(half)}`)),
      nextGroup: `next-${String(index)}`,
      now: NOW,
    }),
  );
  return act(() => result.current.mutateAsync({ plans, fields: RESOLUTION_FIELDS }));
}

async function autoPay(database: Database) {
  const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
  return act(() => result.current.mutateAsync({ today: TODAY }));
}

describe('a repeating take-out is never stopped by a reached Goal', () => {
  it('by one press', async () => {
    const rows = takeOut('back', '2026-12-05', 10000);
    const database = await seeded(150000, rows);
    const { undo } = await pay(database, rows);
    expect(await waitingDates(database)).toEqual(['2027-01-05', '2027-01-05']);
    expect(await waitingAnswers(database)).toEqual([1, 1]);
    expect(undo[0]).not.toHaveProperty('goalStopped');
  });

  it('by Auto-pay', async () => {
    const database = await seeded(150000, takeOut('back', '2026-12-05', 10000));
    expect(await autoPay(database)).toMatchObject({ paid: 1, goalStops: 0 });
    expect(await waitingDates(database)).toEqual(['2027-01-05', '2027-01-05']);
    expect(await waitingAnswers(database)).toEqual([1, 1]);
  });
});

describe('the running total of one write goes down by a take-out', () => {
  // 600.00 saved, 200.00 out, then 500.00 in: 900.00, short of the 1000.00 Target.
  const rows = () => [
    takeOut('back', '2026-12-04', 20000),
    [contribution('c1', '2026-12-05', 50000)],
  ];

  it('in a batch', async () => {
    const [out, into] = rows() as [Entry[], Entry[]];
    const database = await seeded(60000, [...out, ...into]);
    await pay(database, out, into);
    expect(await waitingDates(database)).toEqual(['2027-01-04', '2027-01-04', '2027-01-05']);
  });

  it('by Auto-pay', async () => {
    const database = await seeded(60000, rows().flat());
    expect(await autoPay(database)).toMatchObject({ paid: 2, goalStops: 0 });
    expect(await waitingDates(database)).toEqual(['2027-01-04', '2027-01-04', '2027-01-05']);
  });
});

describe('a reached Goal that falls below its Target again', () => {
  const fall = {
    'a take-out': takeOut('fall', '2026-12-08', 30000),
    'a Withdrawal of the same size': [contribution('fall', '2026-12-08', 30000)].map((row) => ({
      ...row,
      direction: 'outflow' as const,
    })),
  };

  it.each(Object.entries(fall))(
    'does not restart a stopped Contribution after %s',
    async (_, rows) => {
      const stopped = contribution('c1', '2026-12-05', 50000);
      const database = await seeded(60000, [stopped]);
      await pay(database, [stopped]);
      expect(await waitingDates(database)).toEqual([]);

      const posted = rows.map((row) => ({ ...row, status: 'posted' as const, scheduleKind: null }));
      await database.tracker.write('entry:fall', posted.map(createEntryStatement));
      await autoPay(database);

      // 1100.00 less 300.00 is 800.00: short again, and the ended series stays ended.
      expect(await waitingDates(database)).toEqual([]);
      const saved = await database.client.query<{ n: number }>(
        "SELECT COUNT(*) AS n FROM entries WHERE goal_id = 'g1' AND status = 'posted'",
      );
      expect(saved[0]?.n).toBe(rows.length + 2);
    },
  );
});
