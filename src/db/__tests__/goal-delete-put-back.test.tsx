import type { GoalId } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useDeleteGoal, useUndoDeleteGoal } from '../hooks/use-goal-delete';
import { useUpdateGoal } from '../hooks/use-goal-writes';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { setUp } from './installment-race-setup';

const goal = testGoal({ id: 'g-1' as GoalId, name: 'old' });

describe('a Goal brought back while its edit and its stored, unanswered Delete still wait', () => {
  it.each(['Put back', 'Undo'] as const)('is live and edited after %s', async (way) => {
    const { db, disk, database, lostAtNextStart } = await setUp();
    await db.transaction([goalStatement(goal)]);
    const { result } = renderHook(
      () => ({
        edit: useUpdateGoal(),
        remove: useDeleteGoal(),
        'Put back': useRestoreItem(),
        Undo: useUndoDeleteGoal(),
      }),
      { wrapper: wrapperFor(database) },
    );
    const settle = () =>
      act(async () => {
        await database.tracker.flush();
        await new Promise((go) => setTimeout(go, 20));
      });
    disk.failing = true;
    await act(async () => {
      await expect(result.current.edit.mutateAsync({ ...goal, name: 'new' })).rejects.toThrow(
        'Not saved yet',
      );
      await expect(result.current.remove.mutateAsync({ goalId: goal.id })).rejects.toThrow(
        'Not saved yet',
      );
    });
    disk.failing = false;
    // The edit fails again; the Delete is stored, but its answer is lost.
    const real = db.transaction.bind(db);
    db.transaction = async (statements, options) => {
      if (statements.some((one) => one.sql.includes('recently_deleted'))) {
        await real(statements, options);
      }
      throw new Error('no answer');
    };
    await settle();
    db.transaction = real;
    const items = await listAllBinItems(db);
    expect(items).toHaveLength(1);
    expect(await db.query('SELECT name FROM goals')).toEqual([]);
    expect(database.tracker.getState().unsavedCount).toBe(2);

    await act(async () => {
      await result.current[way].mutateAsync({ itemId: items[0]?.id ?? '' });
    });
    await settle();
    expect(await db.query('SELECT name FROM goals')).toEqual([{ name: 'new' }]);
    expect(database.tracker.getState().unsavedCount).toBe(0);
    expect(await lostAtNextStart()).toBe(0);
  });
});
