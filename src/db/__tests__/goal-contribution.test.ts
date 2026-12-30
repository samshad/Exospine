import type { AccountId, CivilDate, Entry, EntryId, MinorUnits } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useSaveGoalContribution } from '../hooks/use-goal-contribution';
import { getEntry } from '../repositories/entries-repository';
import { startDatabase } from '../startup/start-database';
import { testEntry, testTransferHalf } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';

async function open() {
  const started = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: createMemoryClient,
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (started.kind !== 'ready') throw new Error('database did not start');
  const goal = testGoal();
  const saved = await started.database.tracker.write('goal:seed', [goalStatement(goal)]);
  expect(saved.saved).toBe(true);
  return { database: started.database, goalId: goal.id };
}

const series = {
  status: 'scheduled' as const,
  scheduleKind: 'repeating' as const,
  repeatEvery: 1,
  repeatUnit: 'monthly' as const,
  accountId: null,
};
const read = (database: Awaited<ReturnType<typeof open>>['database'], id: string) =>
  getEntry(database.client, id as EntryId);

describe('useSaveGoalContribution (story 39)', () => {
  it('writes one Repeating scheduled Entry linked to the Goal, with its next occurrence', async () => {
    const { database, goalId } = await open();
    const one: Entry = testEntry({ id: 'one' as EntryId, direction: 'inflow', ...series });
    const next: Entry = { ...one, id: 'two' as EntryId };
    const { result } = renderHook(() => useSaveGoalContribution(), {
      wrapper: wrapperFor(database),
    });

    await act(() => result.current.mutateAsync({ goalId, rows: [one], next: [next] }));

    for (const id of ['one', 'two']) {
      const stored = await read(database, id);
      expect(stored?.goalId).toBe(goalId);
      expect(stored?.scheduleKind).toBe('repeating');
    }
  });

  it('writes both Transfer halves with goal_id set', async () => {
    const { database, goalId } = await open();
    const half = (id: string, direction: Entry['direction'], account: string): Entry =>
      testTransferHalf({
        ...series,
        id: id as EntryId,
        direction,
        accountId: account as AccountId,
      });
    const out = half('out', 'outflow', 'cash');
    const into = half('in', 'inflow', 'savings');
    const { result } = renderHook(() => useSaveGoalContribution(), {
      wrapper: wrapperFor(database),
    });

    await act(() => result.current.mutateAsync({ goalId, rows: [out, into], next: [] }));

    expect((await read(database, 'out'))?.goalId).toBe(goalId);
    expect((await read(database, 'in'))?.goalId).toBe(goalId);
  });

  describe('stops at the Goal (story 42)', () => {
    const paid = (over: Partial<Entry> = {}): Entry =>
      testEntry({
        id: 'one' as EntryId,
        direction: 'inflow',
        amount: 100000 as MinorUnits,
        status: 'posted',
        scheduleKind: 'repeating',
        repeatEvery: 1,
        repeatUnit: 'monthly',
        nextOccurrenceCreated: true,
        ...over,
      });
    const waiting = (row: Entry): Entry => ({
      ...row,
      id: 'two' as EntryId,
      status: 'scheduled',
      nextOccurrenceCreated: false,
    });

    it('writes no next occurrence when the posted first payment reaches the Goal', async () => {
      const { database, goalId } = await open();
      const first = paid();
      const { result } = renderHook(() => useSaveGoalContribution(), {
        wrapper: wrapperFor(database),
      });

      const done = await act(() =>
        result.current.mutateAsync({ goalId, rows: [first], next: [waiting(first)] }),
      );

      expect(done.goalStopped).toBe(true);
      expect(await read(database, 'two')).toBeNull();
      expect((await read(database, 'one'))?.nextOccurrenceCreated).toBe(false);
    });

    it('keeps the next occurrence when the series has an end date', async () => {
      const { database, goalId } = await open();
      const first = paid({ repeatEndOn: '2027-12-01' as CivilDate });
      const { result } = renderHook(() => useSaveGoalContribution(), {
        wrapper: wrapperFor(database),
      });

      const done = await act(() =>
        result.current.mutateAsync({ goalId, rows: [first], next: [waiting(first)] }),
      );

      expect(done.goalStopped).toBe(false);
      expect((await read(database, 'two'))?.status).toBe('scheduled');
    });
  });
});
