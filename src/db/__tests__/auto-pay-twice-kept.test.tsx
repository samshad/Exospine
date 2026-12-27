import { type AccountId, DEFAULT_ACCOUNT_ID, type Entry, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { createAccountStatements } from '../repositories/accounts-repository';
import { goalSavedTotals } from '../repositories/goals-repository';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { binAccount } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { keptThenSaved, setUp, TODAY as LOAN_TODAY } from './installment-race-setup';
import { bill, day, upcoming } from './schedule-fixtures';
import { openRefusing } from './shared-key-setup';

const TODAY = day('2026-12-10');
const TOMORROW = day('2026-12-11');
const goal = testGoal();

const transfer = (): Entry[] => {
  const { id: _id, ...plan } = bill('t', '2026-11-05');
  const { status, scheduleKind, occurredOn, dueOn, repeatEvery, repeatUnit, seriesId } = plan;
  const shared = { status, scheduleKind, occurredOn, dueOn, repeatEvery, repeatUnit, seriesId };
  return testTransfer('t', DEFAULT_ACCOUNT_ID, 'sav' as AccountId, {
    ...shared,
    seriesDay: plan.seriesDay,
    title: 'transfer',
  });
};

/** Every kind of row that the plans of Auto-pay write; three of them with several overdue ones. */
const everyKind = (): Entry[] => [
  bill('b', '2026-10-05', { title: 'expense' }),
  bill('i', '2026-12-05', { title: 'income', direction: 'inflow' }),
  bill('s', '2026-12-01', { title: 'subscription', scheduleKind: 'subscription' }),
  bill('g', '2026-11-05', { title: 'goal', direction: 'inflow', goalId: goal.id }),
  upcoming('u', '2026-12-09', { title: 'upcoming' }),
  ...transfer(),
];

async function open(rows: readonly Entry[]) {
  const app = await openRefusing();
  const at = utcMillis(50_000);
  await app.database.tracker.write('account:seed', [
    ...createAccountStatements(binAccount('sav'), null, at),
    goalStatement(goal),
    setAutoPaySettingStatement('repeating', true, at),
    setAutoPaySettingStatement('subscriptions', true, at),
    setAutoPaySettingStatement('upcoming', true, at),
  ]);
  await app.seed(rows);
  const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(app.database) });
  const run =
    (today = TODAY) =>
    () =>
      result.current.mutateAsync({ today });
  /** A change of one waiting row that is stored although the run before it still waits. */
  const change = async (sql: string) => {
    app.disk.refuse = 1;
    await act(() => app.database.tracker.write('entry:change', [{ sql, params: [] }]));
  };
  const saved = async () => (await goalSavedTotals(app.database.client, goal)).saved;
  return { ...app, run, change, saved };
}

const paidOf = (rows: readonly string[]) =>
  rows.filter((row) => row.includes('| posted |')).map((row) => row.split(' | ')[0]);

describe('a second Auto-pay run while the first one waits (#736)', () => {
  it.each([
    ['on the same day', TODAY],
    ['after midnight', TOMORROW],
  ])('%s pays every kind of row once, as one run does', async (_when, second) => {
    const once = await open(everyKind());
    await act(once.run());
    const twice = await open(everyKind());
    twice.disk.refuse = 9;
    await twice.kept(twice.run());
    await twice.kept(twice.run(second));
    await twice.recover();

    // After midnight both runs land, each under its own key: the SQL guard holds the second back.
    expect(await twice.stored()).toEqual(await once.stored());
    expect(paidOf(await twice.stored())).toHaveLength(3 + 1 + 1 + 2 + 1 + 4);
    expect(await twice.saved()).toEqual(await once.saved());
    expect({ told: twice.told, unsaved: twice.unsaved() }).toEqual({
      told: [true, true],
      unsaved: 0,
    });
  });

  it('loses no row of the first run when another row became due in between', async () => {
    const app = await open([bill('a', '2026-12-05', { title: 'A' })]);
    app.disk.refuse = 1;
    await app.kept(app.run());
    app.disk.refuse = 1;
    await act(() => app.seed([bill('b', '2026-12-06', { title: 'B' })]));
    app.disk.refuse = 9;
    await app.kept(app.run());
    await app.recover();
    expect(paidOf(await app.stored())).toEqual(['A', 'B']);
  });

  it('does not pay a row that was moved to a later day after the first run', async () => {
    const app = await open([
      bill('a', '2026-12-05', { title: 'A' }),
      bill('b', '2026-12-06', { title: 'B' }),
    ]);
    app.disk.refuse = 1;
    await app.kept(app.run());
    await app.change("UPDATE entries SET due_on = '2027-03-05' WHERE id = 'a'");
    app.disk.refuse = 9;
    await app.kept(app.run());
    await app.recover();
    expect(paidOf(await app.stored())).toEqual(['B']);
  });

  it('pays an Installment once when both runs wait', async () => {
    const setup = await setUp();
    await setup.db.transaction([setAutoPaySettingStatement('upcoming', true, utcMillis(1))]);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(setup.database) });
    const run = () => result.current.mutateAsync({ today: LOAN_TODAY });
    await keptThenSaved(setup, [run, run]);
    expect(await setup.payments()).toEqual([25000]);
    expect(await setup.waiting()).toHaveLength(3);
  });
});

describe('a kept Auto-pay run that lands late', () => {
  it.each([
    ['skipped', "UPDATE entries SET status = 'skipped' WHERE id = 'a'"],
    ['paid by hand', "UPDATE entries SET status = 'posted', title = 'Hand' WHERE id = 'a'"],
    ['deleted', "DELETE FROM entries WHERE id = 'a'"],
  ])('leaves a row alone that was %s meanwhile', async (_how, sql) => {
    const app = await open([bill('a', '2026-12-05', { title: 'A' })]);
    app.disk.refuse = 1;
    await app.kept(app.run());
    await app.change(sql);
    const before = await app.stored();
    await app.recover();
    expect(await app.stored()).toEqual(before);
  });
});
