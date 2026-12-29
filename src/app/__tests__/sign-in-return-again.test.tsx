import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { device, PERSON, signedInStorage } from './helpers/sign-in-app';
import {
  arrange,
  DATA,
  type DeviceState,
  protectStorage,
  settingsCard,
  storageFor,
  syncSection,
  toasts,
} from './helpers/sign-in-screen';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';

const CANCELLED = 'Google sign-in was cancelled.';
const OLD = 'old@example.com';
const NEW = 'new@example.com';

beforeEach(() => {
  protectStorage();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** One Device with a page before the first one, so Back has somewhere to go. */
function openFrom(path: string, from: string, state: DeviceState) {
  const login = createFakeLoginPort();
  arrange(login, state);
  const storage = storageFor(state);
  const start = () => memoryStart(ONBOARDED, storage, undefined, login)();
  const render = () => renderApp({ path, from, start });
  return { login, render };
}

async function expectAt(router: ReturnType<typeof renderApp>['router'], path: string) {
  await waitFor(() => {
    expect(router.state.location.pathname + router.state.location.search).toBe(path);
  });
}

describe('Back and Reload after a message', () => {
  it('Back shows no second message, and Forward has no reason in the address', async () => {
    const { render } = openFrom('/overview?sign-in=cancelled', '/settings', 'local-only');
    const { router } = render();
    expect(await screen.findByText(CANCELLED)).toBeInTheDocument();
    await expectAt(router, '/overview');
    await pass(20_000);
    expect(toasts()).toEqual([]);

    await act(() => router.navigate(-1));
    await expectAt(router, '/settings');
    await act(() => router.navigate(1));
    await expectAt(router, '/overview');
    await pass(1_000);

    expect(toasts()).toEqual([]);
  });

  it('Reload of the address the app now has shows no message', async () => {
    const { open } = device();
    const first = open('/overview?sign-in=cancelled');
    expect(await screen.findByText(CANCELLED)).toBeInTheDocument();
    await expectAt(first.router, '/overview');
    const { pathname, search } = first.router.state.location;
    await pass(20_000);
    first.unmount();

    const second = open(pathname + search);
    expect(await screen.findByRole('heading', { name: 'Your Money Overview' })).toBeInTheDocument();
    await pass(1_000);

    expect(toasts()).toEqual([]);
    await expectAt(second.router, '/overview');
  });
});

/** The page's state words and the email, as a person sees them. */
async function expectState(words: string) {
  const box = await syncSection();
  expect(await within(box).findByText(words)).toBeInTheDocument();
  expect(box).toHaveTextContent(PERSON);
}

describe('an untouched Data & Backup page', () => {
  it.each([
    { state: 'signed-in' as const, words: 'Signed in', badge: 'Signed in', held: false },
    {
      state: 'offline' as const,
      words: 'Signed in, but offline',
      badge: 'Google Drive Offline',
      held: true,
    },
    { state: 'expired' as const, words: 'Sign-in expired', badge: 'Sign-in expired', held: true },
  ])('$state: Reload and Back keep it, one ask per load', async (row) => {
    const { login, render } = openFrom(DATA, '/settings', row.state);
    const load = async (loads: number) => {
      // Held until the page is drawn, as with a real server, so start and page share one ask.
      const release = row.held ? login.hold('refresh') : null;
      const view = render();
      if (release !== null) {
        await expectState('Checking your sign-in\u2026');
        release();
      }
      await expectState(row.words);
      await pass(1_000);
      expect(login.count('refresh')).toBe(loads);
      return view;
    };
    (await load(1)).unmount();
    const { router } = await load(2);

    await act(() => router.navigate(-1));

    await expectAt(router, '/settings');
    expect(await within(await settingsCard()).findByText(row.badge)).toBeInTheDocument();
    await pass(1_000);
    expect(login.count('refresh')).toBe(2);
    expect(toasts()).toEqual([]);

    await act(() => router.navigate(1));

    await expectState(row.words);
  });
});

describe('expired as one account, then signed in as another with the server unreachable', () => {
  it('never shows the old email, and shows the new one once the connection returns', async () => {
    const storage = signedInStorage(OLD);
    const { login, open } = device(storage);
    login.answerRefresh({ status: 401 });
    const expired = open('/settings');
    expect(await within(await settingsCard()).findByText('Sign-in expired')).toBeInTheDocument();
    expect(document.body).toHaveTextContent(OLD);
    expired.unmount();

    login.answerRefresh('no-connection');
    const release = login.hold('refresh');
    const { router } = open('/overview?sign-in=ok');
    await waitFor(() => {
      expect(login.count('refresh')).toBe(2);
    });
    expect(document.body).not.toHaveTextContent(OLD);
    release();
    expect(await screen.findByText('Signed in with Google.')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(OLD);

    await act(() => router.navigate('/settings'));
    expect(
      await within(await settingsCard()).findByText('Google Drive Offline'),
    ).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(OLD);
    await act(() => router.navigate(DATA));
    const box = await syncSection();
    expect(await within(box).findByText('Signed in, but offline')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(OLD);

    login.answerRefresh({
      status: 200,
      body: { accessToken: 'token', expiresIn: 3600, email: NEW, accountId: 'account-2' },
    });
    act(() => {
      login.goOnline();
    });

    expect(await within(box).findByText('Signed in')).toBeInTheDocument();
    expect(box).toHaveTextContent(NEW);
    expect(document.body).not.toHaveTextContent(OLD);
  });
});
