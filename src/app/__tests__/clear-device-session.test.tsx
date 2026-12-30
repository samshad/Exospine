import { type Database, saveKeys, startDatabase, type StartupResult } from '@/db';
import { createMemoryClient, createMemoryStorage, fixedOwnership } from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

const SEARCH = 'Search by name, note, account, or category…';
const MINIMUM = '"minAmount":"200"';

/** Every session storage value of this tab, joined. */
const kept = () =>
  Array.from({ length: window.sessionStorage.length }, (_, index) =>
    window.sessionStorage.getItem(window.sessionStorage.key(index) ?? ''),
  ).join(' ');

function failableStart() {
  const control = { failing: false };
  let database: Database | null = null;
  const start = async (): Promise<StartupResult> => {
    const result = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: async () => {
        const real = await createMemoryClient();
        return {
          ...real,
          transaction: (statements) =>
            control.failing ? Promise.reject(new Error('disk full')) : real.transaction(statements),
        };
      },
      requestPersistence: () => Promise.resolve(),
      storage: createMemoryStorage(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
    if (result.kind === 'ready') {
      database = result.database;
      await database.tracker.write(saveKeys.preference('seed'), ONBOARDED);
    }
    return result;
  };
  return { control, start };
}

beforeEach(() => {
  window.sessionStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

type User = ReturnType<typeof userEvent.setup>;

/** Waits for the history key of a settled page first: before that the app can drop a letter. */
async function typeSearch(user: User, router: ReturnType<typeof renderApp>['router']) {
  const box = await screen.findByRole('textbox', { name: SEARCH });
  await waitFor(() => {
    expect(router.state.location.key).not.toBe('default');
  });
  await user.type(box, 'therapist');
}

async function confirmClear(user: User) {
  await user.click(await screen.findByRole('button', { name: 'Clear This Device' }));
  await user.type(await screen.findByLabelText('Type CLEAR to confirm'), 'CLEAR');
  await user.click(screen.getByRole('button', { name: 'Clear This Device' }));
}

describe('Clear This Device and the words typed on Entries', () => {
  it('leaves no search word or amount in session storage', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { start } = failableStart();
    const { router } = renderApp({ path: '/entries', start });
    await typeSearch(user, router);
    await user.click(screen.getByRole('button', { name: /^More filters/ }));
    const panel = await screen.findByRole('dialog', { name: 'Filters' });
    await user.type(within(panel).getByLabelText('Minimum'), '200');
    await user.click(within(panel).getByRole('button', { name: 'Apply' }));
    await waitFor(() => {
      expect(kept()).toContain(MINIMUM);
    });
    expect(kept()).toContain('therapist');
    await act(() => router.navigate('/settings'));
    await confirmClear(user);
    expect(
      await screen.findByRole('heading', { name: /Welcome to Exospine/i }),
    ).toBeInTheDocument();
    expect(kept()).not.toContain('therapist');
    expect(kept()).not.toContain(MINIMUM);
  });

  it('keeps the words after a failed clear, and a second press removes them', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { control, start } = failableStart();
    const { router } = renderApp({ path: '/settings', start });
    await screen.findByRole('button', { name: 'Clear This Device' });
    control.failing = true;
    await confirmClear(user);
    expect(
      await screen.findByText("Couldn't clear this device. Nothing was changed. Try again."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/retrying/i)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Clear this device?' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await act(() => router.navigate('/entries'));
    await typeSearch(user, router);
    await waitFor(() => {
      expect(kept()).toContain('therapist');
    });
    control.failing = false;
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    // Nothing retried it: the words are still there, and the app is not cleared.
    expect(kept()).toContain('therapist');
    await act(() => router.navigate('/settings'));
    await confirmClear(user);
    expect(
      await screen.findByRole('heading', { name: /Welcome to Exospine/i }),
    ).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(kept()).not.toContain('therapist');
  });
});
