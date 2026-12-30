import { type Entry, type GoalId, planResolution, RESOLUTION_FIELDS, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { useResolve } from '../hooks/use-resolution-writes';
import { createEntryStatement } from '../repositories/entries-repository';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { binEntry, openBinDatabase } from '../testing/bin-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import type { Database } from '../startup/start-database';
import { amountOf, bill, day } from './schedule-fixtures';

const NOW = utcMillis(50_000);
const TODAY = day('2026-12-10');

/** A 1000.00 Goal "g1" with `saved` already Posted into it, and the given waiting rows. */
async function seeded(saved: number, rows: readonly Entry[]): Promise<Database> {
  const database = await openBinDatabase();
  const posted =
    saved === 0
      ? []
      : [
          binEntry('done', {
            goalId: 'g1',
            direction: 'inflow',
            amount: amountOf(saved),
            occurredOn: day('2026-06-01'),
          }),
        ];
  await database.tracker.write('entry:seed-goal', [
    goalStatement(testGoal({ id: 'g1' as GoalId })),
    ...[...posted, ...rows].map(createEntryStatement),
    setAutoPaySettingStatement('repeating', true, NOW),
  ]);
  return database;
}

const contribution = (id: string, dueOn: string, over: Partial<Entry> = {}) =>
  bill(id, dueOn, { goalId: 'g1', direction: 'inflow', amount: amountOf(50000), ...over });

const waitingDates = async (database: Database) =>
  (
    await database.client.query<{ due_on: string }>(
      "SELECT due_on FROM entries WHERE status = 'scheduled' ORDER BY due_on",
    )
  ).map((row) => row.due_on);

async function payNow(database: Database, row: Entry) {
  const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(database) });
  const plan = planResolution([row], {
    action: 'pay',
    paidOn: day('2026-12-06'),
    amount: null,
    fromNowOn: false,
    fallbackId: () => 'fb',
    stamp: 'now',
    now: NOW,
  });
  // The editor and the list build this plan with no Goal check; the write adds it.
  expect(plan.next).toHaveLength(1);
  return act(() => result.current.mutateAsync({ plans: [plan], fields: RESOLUTION_FIELDS }));
}

describe('the Goal stop rule at the write (story 42)', () => {
  it('stops the series when the payment reaches the Goal, and Undo has no next to remove', async () => {
    const row = contribution('c1', '2026-12-05');
    const database = await seeded(60000, [row]);
    const { undo } = await payNow(database, row);
    expect(await waitingDates(database)).toEqual([]);
    expect(undo[0]?.next).toEqual([]);
    expect(undo[0]).toMatchObject({ goalStopped: true });
  });

  it('keeps the series going while the payment leaves the Goal short', async () => {
    const row = contribution('c1', '2026-12-05');
    const database = await seeded(40000, [row]);
    const { undo } = await payNow(database, row);
    expect(await waitingDates(database)).toEqual(['2027-01-05']);
    expect(undo[0]?.next).toEqual([expect.objectContaining({ id: 'c1_n1' })]);
    expect(undo[0]).not.toHaveProperty('goalStopped');
  });

  it('keeps a series with an end date going when the Goal is reached', async () => {
    const row = contribution('c1', '2026-12-05', { repeatEndOn: day('2027-12-05') });
    const database = await seeded(60000, [row]);
    const { undo } = await payNow(database, row);
    expect(await waitingDates(database)).toEqual(['2027-01-05']);
    expect(undo[0]).not.toHaveProperty('goalStopped');
  });
});

describe('the Goal stop rule in the auto-pay run (story 42)', () => {
  it('pays up to the payment that reaches the Goal and schedules no more', async () => {
    const database = await seeded(0, [contribution('c1', '2026-09-05')]);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    const run = await act(() => result.current.mutateAsync({ today: TODAY }));
    // 500.00 a month toward 1000.00: two payments, then the series ends.
    expect(run.paid).toBe(2);
    expect(run.goalStops).toBe(1);
    expect(await waitingDates(database)).toEqual([]);
  });

  it('counts the payments of every series into one Goal in the same run', async () => {
    const database = await seeded(0, [
      contribution('c1', '2026-12-05', { amount: amountOf(60000) }),
      contribution('c2', '2026-12-05', { amount: amountOf(60000) }),
    ]);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    const run = await act(() => result.current.mutateAsync({ today: TODAY }));
    // 600.00 is short of 1000.00; the second 600.00 reaches it and ends that series. The first
    // series was already given its next one, so one waits.
    expect(run.paid).toBe(2);
    expect(run.goalStops).toBe(1);
    expect(await waitingDates(database)).toEqual(['2027-01-05']);
  });

  it('keeps a series with an end date and a series with no Goal going', async () => {
    const database = await seeded(0, [
      contribution('c1', '2026-12-05', {
        repeatEndOn: day('2027-12-05'),
        amount: amountOf(200000),
      }),
      bill('b1', '2026-12-05'),
    ]);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    const run = await act(() => result.current.mutateAsync({ today: TODAY }));
    expect(run.goalStops).toBe(0);
    expect(await waitingDates(database)).toEqual(['2027-01-05', '2027-01-05']);
  });
});
