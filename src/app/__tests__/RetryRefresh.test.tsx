import { saveKeys, startDatabase, type StartupResult } from '@/db';
import { createMemoryClient, createMemoryStorage, fixedOwnership } from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { seedSaved } from '@/test/seed-saved';
import { ONBOARDING_DONE, renderApp } from './helpers/render-app';

type MemoryClient = Awaited<ReturnType<typeof createMemoryClient>>;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a save that succeeds on a background retry', () => {
  it('refreshes the Main Currency and accounts, so the gate moves on without a reload', async () => {
    const control = { failing: false };
    const start = async (): Promise<StartupResult> => {
      const result = await startDatabase({
        checkSupport: () => Promise.resolve({ ok: true, value: true }),
        ownership: fixedOwnership(),
        openClient: async (): Promise<MemoryClient> => {
          const real = await createMemoryClient();
          return {
            ...real,
            transaction: (statements, options) =>
              control.failing
                ? Promise.reject(new Error('disk full'))
                : real.transaction(statements, options),
          };
        },
        requestPersistence: () => Promise.resolve(),
        storage: createMemoryStorage(),
        login: createFakeLoginPort(),
        drive: openFakeDrive,
      });
      if (result.kind === 'ready')
        await seedSaved(
          result.database.tracker.write(saveKeys.preference('seed'), ONBOARDING_DONE),
        );
      return result;
    };
    renderApp({ start });

    await screen.findByRole('heading', { name: /Main Currency/i });
    control.failing = true;
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await screen.findByText('1 change not saved. Retrying…');

    control.failing = false;
    await act(() => vi.advanceTimersByTimeAsync(30_000));

    expect(await screen.findByRole('navigation', { name: 'Workspaces' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Main Currency/i })).not.toBeInTheDocument();
  });
});
