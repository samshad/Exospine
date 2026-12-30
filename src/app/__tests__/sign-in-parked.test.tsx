import { createTabOwnership, saveKeys, startDatabase, type StartupResult } from '@/db';
import { createFakeBrowser, createMemoryClient, createMemoryStorage } from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort, type FakeLoginPort } from '@/db/testing/fake-login-port';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';
import { NOTE_KEY, PERSON } from './helpers/sign-in-app';
import { toasts } from './helpers/sign-in-screen';

const BACK = '/overview?sign-in=ok';

/** One tab of one browser: shared locks, messages and storage, its own database and calls. */
function tab(
  browser: ReturnType<typeof createFakeBrowser>,
  storage: ReturnType<typeof createMemoryStorage>,
  tabId: string,
  login: FakeLoginPort,
) {
  const reload = vi.fn();
  const start = async (): Promise<StartupResult> => {
    const result = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: createTabOwnership({
        locks: browser.lockPort(),
        channel: browser.channelPort(),
        reload,
        tabId,
      }),
      openClient: createMemoryClient,
      requestPersistence: () => Promise.resolve(),
      storage: storage.otherTab(),
      login,
      drive: openFakeDrive,
    });
    if (result.kind === 'ready') {
      await result.database.tracker.write(saveKeys.preference('seed'), ONBOARDED);
    }
    return result;
  };
  return { start, reload };
}

describe('coming back from Google into a Parked Tab', () => {
  it('sends nothing, and after "Use here" and its reload shows the message once', async () => {
    const browser = createFakeBrowser();
    const storage = createMemoryStorage();
    const activeLogin = createFakeLoginPort();
    const active = await tab(browser, storage, 'a', activeLogin).start();
    expect(active.kind).toBe('ready');
    const login = createFakeLoginPort();
    const parked = tab(browser, storage, 'b', login);
    const first = renderApp({ path: BACK, start: parked.start });
    const useHere = await screen.findByRole('button', { name: 'Use here' });
    expect(login.calls).toEqual([]);
    expect(activeLogin.calls).toEqual([]);
    expect(storage.get(NOTE_KEY)).toBeNull();
    expect(toasts()).toEqual([]);

    await userEvent.click(useHere);
    expect(parked.reload).toHaveBeenCalledTimes(1);
    expect(login.calls).toEqual([]);
    const { pathname, search } = first.router.state.location;
    expect(pathname + search).toBe(BACK);
    first.unmount();

    // The reload: the old page unloads, then a fresh start at the same address.
    browser.crashHolder();
    const { router } = renderApp({ path: BACK, start: tab(browser, storage, 'c', login).start });

    expect(await screen.findByText(`Signed in as ${PERSON}.`)).toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.search).toBe('');
    });
    expect(toasts()).toHaveLength(1);
    expect(login.count('refresh')).toBe(1);
  });
});
