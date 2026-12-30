/**
 * Beside `sign-in-asks`: after an error of the login server, a run that Sync makes by itself asks no
 * second time within 20 s. M5.1 plan §3 and §6, "at most one refresh per load"; M5.2 plan §9, "Runs
 * when signed in". `checkNow` is a look "as when the page is shown".
 */
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Database } from '@/db';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { signedInStorage } from './helpers/sign-in-app';
import { arrange, protectStorage, settingsCard } from './helpers/sign-in-screen';

beforeEach(protectStorage);
afterEach(() => {
  vi.useRealTimers();
});

describe('a run of Sync after an error of the login server', () => {
  it('asks no second time before 20 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const login = createFakeLoginPort();
    arrange(login, 'offline');
    const open = memoryStart(ONBOARDED, signedInStorage(), undefined, login);
    let database: Database | undefined;
    renderApp({
      path: '/settings',
      start: async () => {
        const result = await open();
        if (result.kind === 'ready') database = result.database;
        return result;
      },
    });
    expect(await within(await settingsCard()).findByText('Google Drive Offline')).toBeVisible();
    expect(screen.queryByText('Signed in')).not.toBeInTheDocument();
    expect(login.count('refresh')).toBe(1);

    /** Fake time goes on by `ms`, then Sync makes a run by itself and gets time to finish it. */
    const runAfter = async (ms: number) => {
      await act(() => vi.advanceTimersByTimeAsync(ms));
      await act(async () => {
        database?.sync.checkNow();
        await vi.advanceTimersByTimeAsync(200);
      });
    };
    expect(database).toBeDefined();
    await runAfter(0);
    await runAfter(9_000);
    await runAfter(8_500);
    expect(login.count('refresh')).toBe(1);

    // Past 20 s a request may come again; no source says that it must.
    await runAfter(5_000);
    expect(login.count('refresh')).toBeLessThanOrEqual(2);
  });
});
