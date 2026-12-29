import { createTabOwnership } from '@/db';
import { createFakeBrowser } from '@/db/testing';
import { createFakeLoginPort, FAKE_REFRESH_ANSWER } from '@/db/testing/fake-login-port';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderApp } from './helpers/render-app';
import { clearableDevice, clearFromSettings, DATA_BACKUP, flush } from './helpers/sign-out-app';
import { NOTE_KEY, SIGN_OUT_MARK, signedInStorage } from './helpers/sign-in-app';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

/** One browser: tab `a` is the app on screen, `takeOver` is another tab pressing "Use here". */
function twoTabs() {
  const browser = createFakeBrowser();
  const storage = signedInStorage();
  const ownership = (tabId: string) => {
    const reload = vi.fn();
    const port = createTabOwnership({
      locks: browser.lockPort(),
      channel: browser.channelPort(),
      reload,
      tabId,
    });
    return { port, reload };
  };
  const a = ownership('a');
  const tabA = clearableDevice(storage.otherTab(), a.port);
  const askForData = async () => {
    const b = ownership('b');
    expect(await b.port.start()).toBe('parked');
    return { done: b.port.useHere(), reload: b.reload };
  };
  /** The reload of tab `b`: a fresh start with the lock free and its own login server. */
  const reloadAsActive = (path: string) => {
    browser.crashHolder();
    const c = ownership('c');
    const login = createFakeLoginPort();
    const tab = clearableDevice(storage.otherTab(), c.port, login);
    renderApp({ path, start: tab.start });
    return login;
  };
  return { storage, tabA, reloadA: a.reload, askForData, reloadAsActive };
}

describe('another tab takes the data over', () => {
  it('asks again on "online" while it is still the Active Tab', async () => {
    const { tabA } = twoTabs();
    tabA.login.answerRefresh({ status: 502 });
    // Settings, not Data & Backup: opening that page asks again by itself.
    renderApp({ path: '/settings', start: tabA.start });
    await screen.findByText('Google Drive Offline');
    expect(tabA.login.count('refresh')).toBe(1);

    act(() => {
      tabA.login.goOnline();
    });

    await waitFor(() => {
      expect(tabA.login.count('refresh')).toBe(2);
    });
  });

  it('stops asking the server, also on "online"', async () => {
    const { tabA, reloadA, askForData } = twoTabs();
    tabA.login.answerRefresh({ status: 502 });
    renderApp({ path: '/settings', start: tabA.start });
    await screen.findByText('Google Drive Offline');

    const b = await act(async () => {
      const asked = await askForData();
      await asked.done;
      return asked;
    });
    // Both tabs reload once tab `a` has let the data go.
    await waitFor(() => {
      expect(b.reload).toHaveBeenCalled();
      expect(reloadA).toHaveBeenCalled();
    });
    expect(tabA.login.count('refresh')).toBe(1);
    act(() => {
      tabA.login.goOnline();
    });
    await flush();

    expect(tabA.login.count('refresh')).toBe(1);
    expect(tabA.login.count('signOut')).toBe(0);
  });

  it('ignores a refresh that answers after the takeover', async () => {
    const { storage, tabA, askForData } = twoTabs();
    tabA.login.answerRefresh({
      status: 200,
      body: { ...FAKE_REFRESH_ANSWER, email: 'late@example.com' },
    });
    const release = tabA.login.hold('refresh');
    renderApp({ path: DATA_BACKUP, start: tabA.start });
    await screen.findByText('Checking your sign-in…');
    const note = storage.get(NOTE_KEY);

    await act(async () => {
      const b = await askForData();
      await b.done;
    });
    release();
    await flush();
    act(() => {
      tabA.login.goOnline();
    });
    await flush();

    expect(storage.get(NOTE_KEY)).toBe(note);
    expect(screen.queryByText('late@example.com', { exact: false })).not.toBeInTheDocument();
    expect(tabA.login.count('refresh')).toBe(1);
  });

  it('while Clear This Device runs, leaves the sign-out to the other tab', async () => {
    const user = userEvent.setup();
    const { storage, tabA, askForData, reloadAsActive } = twoTabs();
    const first = renderApp({ path: '/settings', start: tabA.start });
    await screen.findByText('Signed in');
    const release = tabA.holdClear();
    await clearFromSettings(user);

    await act(async () => {
      const b = await askForData();
      release();
      await b.done;
    });

    await waitFor(() => {
      expect(storage.get(SIGN_OUT_MARK)).toBe('1');
    });
    expect(storage.get(NOTE_KEY)).toBeNull();
    act(() => {
      tabA.login.goOnline();
    });
    await flush();
    expect(tabA.login.count('signOut')).toBe(0);
    first.unmount();

    const login = reloadAsActive(DATA_BACKUP);

    await waitFor(() => {
      expect(storage.get(SIGN_OUT_MARK)).toBeNull();
    });
    await flush();
    expect(login.count('signOut')).toBe(1);
    expect(login.count('refresh')).toBe(0);
    expect(tabA.login.count('signOut')).toBe(0);
  });
});
