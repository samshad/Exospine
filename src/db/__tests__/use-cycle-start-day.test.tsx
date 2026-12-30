import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useCycleStartDay, useSetCycleStartDay } from '../hooks/use-cycle-start-day';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

describe('useSetCycleStartDay', () => {
  it('saves the start day at once and refreshes the read', async () => {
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
    const { result } = renderHook(
      () => ({ day: useCycleStartDay(), write: useSetCycleStartDay() }),
      { wrapper: wrapperFor(started.database) },
    );
    await waitFor(() => {
      expect(result.current.day.data).toBe(1);
    });

    await act(() => result.current.write.mutateAsync(25));

    await waitFor(() => {
      expect(result.current.day.data).toBe(25);
    });
  });
});
