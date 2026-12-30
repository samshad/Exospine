import type { CurrencyCode, Entry, Goal, GoalId } from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { useGoalSavedTotals, useGoalSavedTotalsList } from '../goals';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { testGoal } from '../testing/goal-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { entrySeed } from '../testing/seeds';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { made } from './overview-fixture';
import { queryKeys } from '../hooks/query-keys';

let writer: DbClient | null = null;
const ONE = testGoal({ id: 'g1' as GoalId });
const TWO = testGoal({ id: 'g2' as GoalId, currency: 'USD' as CurrencyCode });
const LEDGER: Entry[] = [
  made('a', '2026-12-01', { goalId: 'g1', direction: 'inflow', amount: 700 as never }),
  made('b', '2026-12-02', {
    goalId: 'g2',
    direction: 'inflow',
    amount: 90 as never,
    currency: 'USD' as CurrencyCode,
  }),
];

async function open() {
  const started = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: async () => {
      writer = await createMemoryClient();
      return writer;
    },
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (started.kind !== 'ready') throw new Error('database did not start');
  await writer?.transaction(entrySeed(LEDGER));
  return started.database;
}

const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

describe('useGoalSavedTotalsList', () => {
  it('returns each Goal Saved total in the order of the Goals, and shares the single-Goal cache', async () => {
    const database = await open();
    const queryClient = newClient();
    const { result } = renderHook(() => useGoalSavedTotalsList([TWO, ONE]), {
      wrapper: wrapperFor(database, queryClient),
    });
    await waitFor(() => {
      expect(result.current.map((r) => r.data?.saved)).toEqual([90, 700]);
    });
    expect(queryClient.getQueryData(queryKeys.goalSavedOf(ONE.id, ONE.currency))).toEqual({
      saved: 700,
    });
    const single = renderHook(() => useGoalSavedTotals(ONE), {
      wrapper: wrapperFor(database, queryClient),
    });
    expect(single.result.current.data).toEqual({ saved: 700 });
  });

  it('shows loading first and a failed read for that Goal alone', async () => {
    const database = await open();
    const failing = {
      ...database,
      client: {
        query: <T extends Record<string, string | number | null>>(
          sql: string,
          params: readonly (string | number | null)[],
        ) =>
          params.includes('g2')
            ? Promise.reject(new Error('read failed'))
            : database.client.query<T>(sql, params),
      },
    };
    const goals: Pick<Goal, 'id' | 'currency'>[] = [ONE, TWO];
    const { result } = renderHook(() => useGoalSavedTotalsList(goals), {
      wrapper: wrapperFor(failing, newClient()),
    });
    expect(result.current[0]?.isPending).toBe(true);
    await waitFor(() => {
      expect(result.current[0]?.data?.saved).toBe(700);
      expect(result.current[1]?.isError).toBe(true);
    });
  });
});
