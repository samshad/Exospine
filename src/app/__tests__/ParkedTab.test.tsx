import { createTabOwnership, saveKeys, startDatabase, type StartupResult } from '@/db';
import { createFakeBrowser, createMemoryClient, createMemoryStorage } from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

/** One browser tab: its own database, sharing the browser's locks, messages and local storage. */
function tab(
  browser: ReturnType<typeof createFakeBrowser>,
  storage: ReturnType<typeof createMemoryStorage>,
  tabId: string,
  control: { failing: boolean } = { failing: false },
) {
  const reload = vi.fn();
  const start = (): Promise<StartupResult> =>
    startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: createTabOwnership({
        locks: browser.lockPort(),
        channel: browser.channelPort(),
        reload,
        tabId,
      }),
      openClient: async () => {
        const real = await createMemoryClient();
        return {
          ...real,
          transaction: (statements) =>
            control.failing ? Promise.reject(new Error('disk full')) : real.transaction(statements),
        };
      },
      requestPersistence: () => Promise.resolve(),
      storage: storage.otherTab(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
  return { start, reload };
}

async function startedTab(
  browser: ReturnType<typeof createFakeBrowser>,
  storage: ReturnType<typeof createMemoryStorage>,
  tabId: string,
  control?: { failing: boolean },
) {
  const first = tab(browser, storage, tabId, control);
  const result = await first.start();
  if (result.kind !== 'ready') throw new Error('expected the first tab to be active');
  return { ...first, database: result.database };
}

describe('the Parked Tab page', () => {
  it('fills the page with one message and one "Use here" button, and nothing else', async () => {
    const browser = createFakeBrowser();
    const storage = createMemoryStorage();
    await startedTab(browser, storage, 'a');

    renderApp({ start: tab(browser, storage, 'b').start });

    expect(
      await screen.findByRole('heading', { name: 'Exospine is open in another tab' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Use here' })).toBeEnabled();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('"Use here" has the Active Tab finish saving, go quiet and reload as a Parked Tab', async () => {
    const browser = createFakeBrowser();
    const storage = createMemoryStorage();
    const control = { failing: false };
    const active = await startedTab(browser, storage, 'a', control);
    control.failing = true;
    await active.database.tracker.write(saveKeys.preference('draft'), [{ sql: 'SELECT 1' }]);
    control.failing = false;
    const parked = tab(browser, storage, 'b');
    renderApp({ start: parked.start });

    await userEvent.click(await screen.findByRole('button', { name: 'Use here' }));

    expect(parked.reload).toHaveBeenCalledTimes(1);
    expect(active.database.tracker.getState().unsavedCount).toBe(0);
    expect(
      await active.database.tracker.write(saveKeys.preference('late'), [{ sql: 'SELECT 1' }]),
    ).toEqual({
      saved: false,
      stopped: true,
    });
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(active.reload).toHaveBeenCalledTimes(1);
  });

  it('does not hold back the reload of a tab that yielded with unsaved changes', async () => {
    const browser = createFakeBrowser();
    const storage = createMemoryStorage();
    const control = { failing: false };
    const active = await startedTab(browser, storage, 'a', control);
    control.failing = true;
    renderApp({ start: () => Promise.resolve({ kind: 'ready', database: active.database }) });
    await act(() =>
      active.database.tracker.write(saveKeys.preference('draft'), [{ sql: 'SELECT 1' }]),
    );
    const warn = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(warn);
    expect(warn.defaultPrevented).toBe(true);

    renderApp({ start: tab(browser, storage, 'b').start });
    await userEvent.click(await screen.findByRole('button', { name: 'Use here' }));

    const reload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(reload);
    expect(reload.defaultPrevented).toBe(false);
  });

  it('"Use here" works on a tab that cannot finish, then says how many changes were not saved', async () => {
    const browser = createFakeBrowser();
    const storage = createMemoryStorage();
    const control = { failing: false };
    const active = await startedTab(browser, storage, 'a', control);
    control.failing = true;
    await active.database.tracker.write(saveKeys.preference('one'), [{ sql: 'SELECT 1' }]);
    await active.database.tracker.write(saveKeys.preference('two'), [{ sql: 'SELECT 1' }]);
    const parked = tab(browser, storage, 'b');
    const { unmount } = renderApp({ start: parked.start });

    await userEvent.click(await screen.findByRole('button', { name: 'Use here' }));
    expect(parked.reload).toHaveBeenCalledTimes(1);
    unmount();

    // The reload: the old page unloads, then a fresh start with the lock free.
    browser.crashHolder();
    renderApp({ start: tab(browser, storage, 'c').start });
    expect(await screen.findByText('2 changes from last time could not be saved')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(/from last time/)).not.toBeInTheDocument();
  });

  it('turns itself into the Active Tab when the Active Tab goes silent', async () => {
    const browser = createFakeBrowser();
    const storage = createMemoryStorage();
    await startedTab(browser, storage, 'a');
    const parked = tab(browser, storage, 'b');
    renderApp({ start: parked.start });
    await screen.findByRole('button', { name: 'Use here' });

    browser.crashHolder();
    await act(() => vi.advanceTimersByTimeAsync(10_300));

    expect(parked.reload).toHaveBeenCalledTimes(1);
  });
});
