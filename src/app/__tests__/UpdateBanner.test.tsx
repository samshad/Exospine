import { type Database, saveKeys, startDatabase, type StartupResult } from '@/db';
import { createMemoryClient, createMemoryStorage, fixedOwnership } from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeUpdatePort } from './helpers/fake-update-port';
import { ONBOARDED, renderApp } from './helpers/render-app';

const BANNER_TEXT = 'A new version is ready';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

/** An app start whose saves fail while `control.failing` is set; `held.database` is its open database. */
function startWithFailingSaves(control: { failing: boolean }, held: { database?: Database }) {
  return async (): Promise<StartupResult> => {
    const result = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: async () => {
        const real = await createMemoryClient();
        return {
          ...real,
          transaction: (statements) =>
            control.failing ? Promise.reject(new Error('no space')) : real.transaction(statements),
        };
      },
      requestPersistence: () => Promise.resolve(),
      storage: createMemoryStorage(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
    if (result.kind !== 'ready') return result;
    held.database = result.database;
    await result.database.tracker.write(saveKeys.preference('seed'), ONBOARDED);
    return result;
  };
}

/** Leaves one change unsaved and visible: the save fails, so it waits to be retried. */
async function leaveOneChangeUnsaved(control: { failing: boolean }, held: { database?: Database }) {
  control.failing = true;
  await act(async () => {
    await held.database?.tracker.write(saveKeys.preference('draft'), [{ sql: 'SELECT 1' }]);
  });
  await screen.findByText('1 change not saved. Retrying…');
}

describe('the update banner', () => {
  it('shows A new version is ready with Reload when an update is ready, and never reloads by itself', async () => {
    const updates = createFakeUpdatePort();
    renderApp({ seed: ONBOARDED, updates });
    await screen.findByRole('navigation', { name: 'Workspaces' });
    expect(screen.queryByText(BANNER_TEXT)).not.toBeInTheDocument();

    act(() => {
      updates.announce();
    });

    expect(await screen.findByText(BANNER_TEXT)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeEnabled();
    await act(() => vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000));
    expect(updates.appliedCount()).toBe(0);
  });

  it('Reload waits for an unsaved change to save, then applies once', async () => {
    const updates = createFakeUpdatePort();
    const control = { failing: false };
    const held: { database?: Database } = {};
    renderApp({ start: startWithFailingSaves(control, held), updates });
    await screen.findByRole('navigation', { name: 'Workspaces' });
    await leaveOneChangeUnsaved(control, held);
    act(() => {
      updates.announce();
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Reload' }));
    expect(updates.appliedCount()).toBe(0);
    expect(screen.getByRole('button', { name: 'Reload' })).toBeDisabled();

    control.failing = false;
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(updates.appliedCount()).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(updates.appliedCount()).toBe(1);
  });

  it('applies at once when nothing is unsaved', async () => {
    const updates = createFakeUpdatePort();
    renderApp({ seed: ONBOARDED, updates });
    await screen.findByRole('navigation', { name: 'Workspaces' });
    act(() => {
      updates.announce();
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Reload' }));

    expect(updates.appliedCount()).toBe(1);
  });

  it('stays busy and usable while saves keep failing, and does not apply', async () => {
    const updates = createFakeUpdatePort();
    const control = { failing: false };
    const held: { database?: Database } = {};
    renderApp({ start: startWithFailingSaves(control, held), updates });
    await screen.findByRole('navigation', { name: 'Workspaces' });
    await leaveOneChangeUnsaved(control, held);
    act(() => {
      updates.announce();
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Reload' }));
    await act(() => vi.advanceTimersByTimeAsync(5 * 60 * 1000));

    const reload = screen.getByRole('button', { name: 'Reload' });
    expect(reload).toBeDisabled();
    expect(reload).toHaveAttribute('aria-busy', 'true');
    expect(updates.appliedCount()).toBe(0);
    expect(screen.getByText('1 change not saved. Retrying…')).toBeVisible();
    await userEvent.click(screen.getByRole('link', { name: 'Accounts' }));
    expect(await screen.findByRole('heading', { name: 'Accounts' })).toBeVisible();
  });

  it('a Parked Tab shows the banner too', async () => {
    const updates = createFakeUpdatePort();
    const useHere = vi.fn(() => Promise.resolve());
    renderApp({
      start: () => Promise.resolve({ kind: 'parked', useHere }),
      updates,
    });
    await screen.findByRole('heading', { name: 'Exospine is open in another tab' });
    expect(screen.queryByText(BANNER_TEXT)).not.toBeInTheDocument();

    act(() => {
      updates.announce();
    });

    expect(await screen.findByText(BANNER_TEXT)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(updates.appliedCount()).toBe(1);
    expect(useHere).not.toHaveBeenCalled();
  });
});
