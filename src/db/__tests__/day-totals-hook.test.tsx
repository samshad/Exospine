import type { CivilDate, Entry } from '@/domain';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { useDayTotals } from '../hooks/use-day-totals';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { entrySeed } from '../testing/seeds';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { made } from './overview-fixture';

let writer: DbClient | null = null;
const december = { from: '2026-12-01' as CivilDate, to: '2026-12-31' as CivilDate };
const LEDGER: Entry[] = [made('a', '2026-12-01', { amount: 100 as never })];

describe('useDayTotals', () => {
  it('reads nothing while enabled is false, then reads once it is true', async () => {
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
    let reads = 0;
    const counting = {
      ...started.database,
      client: {
        query: <T extends Record<string, string | number | null>>(
          sql: string,
          params: readonly (string | number | null)[],
        ) => {
          reads += 1;
          return started.database.client.query<T>(sql, params);
        },
      },
    };
    const { result, rerender } = renderHook(
      ({ on }) => useDayTotals(december, { kind: 'all' }, on),
      { initialProps: { on: false }, wrapper: wrapperFor(counting) },
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reads).toBe(0);
    expect(result.current.data).toBeUndefined();
    rerender({ on: true });
    await waitFor(() => {
      expect(result.current.data?.[0]?.day).toBe('2026-12-01');
    });
    expect(reads).toBe(1);
  });
});
