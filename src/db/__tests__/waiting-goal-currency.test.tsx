/** A change of a Goal's currency that waits, and money put on the Goal meanwhile (#700). */
import type { AccountId, CivilDate, CurrencyCode, Goal, GoalId, MinorUnits } from '@/domain';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useDeleteEntry } from '../hooks/use-delete-writes';
import { useSaveEntry } from '../hooks/use-entries';
import { useReorderGoals, useUpdateGoal } from '../hooks/use-goal-writes';
import { useSaveTransfer } from '../hooks/use-transfer-writes';
import { getGoal, goalEntryCount, goalSavedTotals } from '../repositories/goals-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { open } from './currency-writes-setup';

const GOAL = 'goal-1' as GoalId;
const FROM = 'a1' as AccountId;
const TO = 'a2' as AccountId;
const CAD = 'CAD' as CurrencyCode;
const EUR = 'EUR' as CurrencyCode;
const STORED = testGoal();
const SECOND = testGoal({ id: 'goal-2' as GoalId, name: 'Car', sortOrder: 1 });
const contribution = testEntry({
  accountId: FROM,
  goalId: GOAL,
  direction: 'inflow',
  categoryId: null,
  amount: 5000 as MinorUnits,
});

const stage = async () => {
  const app = await open(true);
  await app.db.transaction([
    accountStatement(testAccount({ id: FROM, name: 'Cash', currency: CAD })),
    accountStatement(testAccount({ id: TO, name: 'Savings', currency: CAD })),
    goalStatement(STORED),
    goalStatement(SECOND),
  ]);
  const { result } = renderHook(
    () => ({
      goal: useUpdateGoal(),
      entry: useSaveEntry(),
      transfer: useSaveTransfer(),
      remove: useDeleteEntry(),
      reorder: useReorderGoals(),
    }),
    { wrapper: wrapperFor(app.database) },
  );
  const screen = () => result.current;
  return {
    ...app,
    screen,
    change: (over: Partial<Goal>) => () => screen().goal.mutateAsync(testGoal(over)),
    addEntry: () =>
      screen().entry.mutateAsync({ entry: contribution, learned: null, next: [], isNew: true }),
    addTransfer: () =>
      screen().transfer.mutateAsync({
        kind: 'create',
        halves: testTransfer('tg', FROM, TO, { goalId: GOAL, amount: 5000 as MinorUnits }),
        next: [],
      }),
    /** The stored Goal, what it counts as Saved, and the currencies of what is linked to it. */
    outcome: async () => {
      const goal = await getGoal(app.db, GOAL);
      if (goal === null) throw new Error('the Goal is gone');
      const linked = await app.db.query<{ currency: string }>(
        'SELECT DISTINCT currency FROM entries WHERE goal_id = ?',
        [GOAL],
      );
      return {
        name: goal.name,
        date: goal.targetDate,
        currency: goal.currency,
        target: goal.targetAmount,
        linked: linked.map((row) => row.currency),
        saved: (await goalSavedTotals(app.db, goal)).saved,
        unsaved: app.unsaved(),
      };
    },
  };
};

const KEPT = {
  name: 'Holiday',
  date: null,
  currency: 'CAD',
  target: 100000,
  linked: ['CAD'],
  saved: 5000,
  unsaved: 0,
};

describe('a waiting change of the currency of a Goal', () => {
  it.each(['addEntry', 'addTransfer'] as const)(
    'keeps CAD and the target when a contribution is typed meanwhile (%s)',
    async (add) => {
      const app = await stage();
      await app.keep(app.change({ currency: EUR, targetAmount: 70000 as MinorUnits }));
      await app.keep(app[add]);
      await app.storageBack();
      expect(await app.outcome()).toEqual(KEPT);
    },
  );

  it('still saves the new name and date of that edit', async () => {
    const app = await stage();
    const date = '2027-06-01' as CivilDate;
    await app.keep(app.change({ currency: EUR, name: 'Japan', targetDate: date }));
    await app.keep(app.addEntry);
    await app.storageBack();
    expect(await app.outcome()).toEqual({ ...KEPT, name: 'Japan', date });
  });

  it('does not store a target typed for JPY as cents of CAD', async () => {
    const app = await stage();
    await app.keep(
      app.change({ currency: 'JPY' as CurrencyCode, targetAmount: 500 as MinorUnits }),
    );
    await app.keep(app.addEntry);
    await app.storageBack();
    expect(await app.outcome()).toEqual(KEPT);
  });

  it('changes the currency and the target when there is no contribution', async () => {
    const app = await stage();
    await app.keep(app.change({ currency: EUR, targetAmount: 70000 as MinorUnits }));
    await app.storageBack();
    expect(await app.outcome()).toEqual({
      ...KEPT,
      currency: 'EUR',
      target: 70000,
      linked: [],
      saved: 0,
    });
  });

  it('changes it too when the one contribution is only in Recently Deleted', async () => {
    const app = await stage();
    await app.addEntry();
    await app.screen().remove.mutateAsync({ entry: contribution, categoryName: null });
    // What the lock in the form asks: a deleted contribution does not count.
    expect(await goalEntryCount(app.db, GOAL)).toBe(0);
    await app.keep(app.change({ currency: EUR, targetAmount: 70000 as MinorUnits }));
    await app.storageBack();
    expect(await app.outcome()).toMatchObject({ currency: 'EUR', target: 70000, unsaved: 0 });
  });

  it('keeps CAD when the answer of the edit is lost and it is sent again', async () => {
    const app = await stage();
    await app.keep(app.change({ currency: EUR, targetAmount: 70000 as MinorUnits }));
    await app.keep(app.addEntry);
    const real = app.db.transaction.bind(app.db);
    let lost = 0;
    let sent = 0;
    vi.spyOn(app.db, 'transaction').mockImplementation(async (statements) => {
      await real(statements);
      if (!statements.some(({ sql }) => sql.includes('UPDATE goals'))) return;
      sent += 1;
      if (lost === 0) {
        lost += 1;
        throw new Error('no answer');
      }
    });
    await app.storageBack();
    await app.storageBack();
    await app.storageBack();
    expect([lost, sent]).toEqual([1, 2]);
    expect(await app.outcome()).toEqual(KEPT);
  });

  it('stores both a waiting edit and a new order of the Goals', async () => {
    const app = await stage();
    await app.keep(app.change({ currency: EUR, name: 'Japan' }));
    await app.keep(() =>
      app
        .screen()
        .reorder.mutateAsync({ current: [STORED, SECOND], orderedIds: [SECOND.id, GOAL] }),
    );
    await app.storageBack();
    const rows = await app.db.query('SELECT name, currency FROM goals ORDER BY sort_order');
    expect(rows).toEqual([
      { name: 'Car', currency: 'CAD' },
      { name: 'Japan', currency: 'EUR' },
    ]);
    expect(app.unsaved()).toBe(0);
  });
});
