import type { CurrencyCode, EntryId, GoalId } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useSaveGoalContribution } from '../hooks/use-goal-contribution';
import { useDeleteGoal } from '../hooks/use-goal-delete';
import { useUpdateGoal } from '../hooks/use-goal-writes';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { testEntry } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { setUp } from './installment-race-setup';

const goal = testGoal({ id: 'g-1' as GoalId, name: 'old' });

/** The order pressed: the Edit of the currency, a Contribution in the old one, the Delete. */
const cases = ['ECD', 'CED', 'EDC', 'DEC', 'CDE', 'DCE'].flatMap((order) =>
  (['posted', 'scheduled'] as const).flatMap((status) =>
    [false, true].map((again) => ({ order, status, again })),
  ),
);

/**
 * The case a changed Goal goes last for: its currency changes while a contribution in the old one
 * still waits, and then the Goal is deleted. `again`: the contribution fails once more when
 * storage is back.
 */
describe('a Goal deleted while its new currency and a contribution in the old one waited', () => {
  it.each(cases)(
    '$order, $status, fails again $again: keeps the edit and the currency of the contribution',
    async ({ order, status, again }) => {
      const { db, disk, database, lostAtNextStart } = await setUp();
      await db.transaction([goalStatement(goal)]);
      const { result } = renderHook(
        () => ({
          edit: useUpdateGoal(),
          add: useSaveGoalContribution(),
          remove: useDeleteGoal(),
          putBack: useRestoreItem(),
        }),
        { wrapper: wrapperFor(database) },
      );
      const block = { on: false };
      const real = db.transaction.bind(db);
      db.transaction = (statements, options) =>
        block.on &&
        statements.some(
          (one) => one.sql.includes('INSERT INTO entries') && one.params?.includes('e-1'),
        )
          ? Promise.reject(new Error('disk busy'))
          : real(statements, options);
      const flush = () =>
        act(async () => {
          await database.tracker.flush();
          await new Promise((go) => setTimeout(go, 20));
        });
      const press: Record<string, () => Promise<unknown>> = {
        E: () =>
          result.current.edit.mutateAsync({
            ...goal,
            name: 'new',
            currency: 'USD' as CurrencyCode,
          }),
        C: () =>
          result.current.add.mutateAsync({
            goalId: goal.id,
            rows: [testEntry({ id: 'e-1' as EntryId, status })],
            next: [],
          }),
        D: () => result.current.remove.mutateAsync({ goalId: goal.id }),
      };
      disk.failing = true;
      for (const key of order)
        await act(async () => {
          await expect(press[key]?.()).rejects.toThrow('Not saved yet');
        });
      disk.failing = false;
      block.on = again;
      await flush();
      block.on = false;
      await flush();
      expect(database.tracker.getState().unsavedCount).toBe(0);
      expect(await db.query('SELECT id FROM goals')).toEqual([]);

      const [item] = await listAllBinItems(db);
      await act(async () => {
        await result.current.putBack.mutateAsync({ itemId: item?.id ?? '' });
      });
      expect(await db.query('SELECT name, currency FROM goals')).toEqual([
        { name: 'new', currency: 'CAD' },
      ]);
      // The setup's Loan has Entries of its own.
      expect(
        await db.query("SELECT id, goal_id, currency, status FROM entries WHERE id = 'e-1'"),
      ).toEqual([{ id: 'e-1', goal_id: goal.id, currency: 'CAD', status }]);
      expect(await lostAtNextStart()).toBe(0);
    },
  );
});
