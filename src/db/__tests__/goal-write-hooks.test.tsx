import type { GoalId } from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { wrapperFor } from '@/db/testing';

import {
  useArchiveGoal,
  useCreateGoal,
  useReorderGoals,
  useUnarchiveGoal,
  useUpdateGoal,
} from '../hooks/use-goal-writes';
import { useArchivedGoals, useGoal, useGoals } from '../hooks/use-goals';
import { saveKeys } from '../save/save-keys';
import { startDatabase } from '../startup/start-database';
import { testGoal } from '../testing/goal-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';

describe('Goal write hooks', () => {
  it('create, update, archive, unarchive and reorder show up in the lists (stories 13, 14)', async () => {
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
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const spy = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(
      () => ({
        list: useGoals(),
        archived: useArchivedGoals(),
        one: useGoal('g1' as GoalId),
        none: useGoal(null),
        create: useCreateGoal(),
        update: useUpdateGoal(),
        archive: useArchiveGoal(),
        unarchive: useUnarchiveGoal(),
        reorder: useReorderGoals(),
      }),
      { wrapper: wrapperFor(started.database, queryClient) },
    );
    const g1 = testGoal({ id: 'g1' as GoalId, name: 'One', isPinned: false });
    const g2 = testGoal({ id: 'g2' as GoalId, name: 'Two', isPinned: false, sortOrder: 99 });

    await act(() => result.current.create.mutateAsync(g1));
    await act(() => result.current.create.mutateAsync(g2));
    await waitFor(() => {
      expect(result.current.list.data?.map((g) => g.id)).toEqual(['g1', 'g2']);
    });
    expect(result.current.list.data?.map((g) => g.sortOrder)).toEqual([0, 1]);
    expect(result.current.none.fetchStatus).toBe('idle');
    expect(result.current.none.data).toBeUndefined();
    expect(spy.mock.calls.map(([filters]) => filters?.queryKey)).toContainEqual(['goals']);

    await act(() =>
      result.current.update.mutateAsync({ ...g1, name: 'Renamed', isArchived: true }),
    );
    await waitFor(() => {
      expect(result.current.one.data?.name).toBe('Renamed');
    });
    expect(result.current.one.data?.isArchived).toBe(false);

    await act(() => result.current.archive.mutateAsync(g1.id));
    await waitFor(() => {
      expect(result.current.archived.data?.map((g) => g.id)).toEqual(['g1']);
    });
    await act(() => result.current.unarchive.mutateAsync(g1.id));
    await waitFor(() => {
      expect(result.current.archived.data).toEqual([]);
    });

    const current = result.current.list.data ?? [];
    await act(() => result.current.reorder.mutateAsync({ current, orderedIds: [g2.id, g1.id] }));
    await waitFor(() => {
      expect(result.current.list.data?.map((g) => g.id)).toEqual(['g2', 'g1']);
    });
  });

  it('keys each write so changes stay in order', () => {
    const id = 'g1' as GoalId;
    expect(saveKeys.goal(id)).toBe('goal:g1');
    expect(saveKeys.goalAction('x')).toBe('goal-action:x');
    expect(saveKeys.goalDelete(id)).toBe('goal-delete:g1');
    expect(saveKeys.goalOrder).toBe('goals:order');
    expect(saveKeys.goalContribution(id)).toBe('goal-contribution:g1');
  });
});
