import { type Entry, type GoalId, listRowKey } from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { useGoalEntries, useGoalEntryCount, useGoalSelectAllKeys } from '../hooks/use-goal-entries';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { entrySeed } from '../testing/seeds';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { made, transferHalves } from './overview-fixture';

const GOAL = 'g1' as GoalId;
let writer: DbClient | null = null;
const LEDGER: Entry[] = [
  made('a', '2026-12-01', { goalId: GOAL, direction: 'inflow' }),
  made('b', '2026-12-03', { goalId: GOAL, status: 'scheduled' }),
  ...transferHalves('tg', '2026-12-05', { goalId: GOAL }),
];

describe('Goal entries hooks', () => {
  it('Select all gives the same keys the Goal rows use, a Transfer as transfer:<group> (story 28)', async () => {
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
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () => ({
        page: useGoalEntries(GOAL),
        count: useGoalEntryCount(GOAL),
        keysOf: useGoalSelectAllKeys(),
      }),
      { wrapper: wrapperFor(started.database, queryClient) },
    );
    await waitFor(() => {
      expect(result.current.page.data?.pages[0]?.entries).toHaveLength(3);
    });
    const rowKeys = (result.current.page.data?.pages[0]?.entries ?? []).map((entry) =>
      listRowKey({ type: 'entry', entry }),
    );
    let keys: string[] = [];
    await act(async () => {
      keys = await result.current.keysOf(GOAL);
    });
    expect(keys).toEqual(rowKeys);
    expect(keys).toEqual(['transfer:tg', 'b', 'a']);
    await waitFor(() => {
      expect(result.current.count.data).toBe(3);
    });
  });
});
