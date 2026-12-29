import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { memoryStart, renderApp } from './helpers/render-app';
import { device, NOTE_KEY, PERSON, signedInStorage } from './helpers/sign-in-app';
import { protectStorage, settingsCard, toasts } from './helpers/sign-in-screen';

const CANCELLED = 'Google sign-in was cancelled.';
const FAILED = "Google sign-in didn't work. Try again.";
const SCOPES = 'Exospine needs both Google Drive permissions to sync. Sign in again and tick both.';
const OK = `Signed in as ${PERSON}.`;

beforeEach(protectStorage);

const back = (outcome: string) => `/overview?keep=1&sign-in=${outcome}`;

/** The one message, once the reason has left the address. */
async function expectMessage(router: ReturnType<typeof renderApp>['router'], message: string) {
  expect(await screen.findByText(message)).toBeInTheDocument();
  await waitFor(() => {
    expect(router.state.location.search).toBe('?keep=1');
  });
  expect(toasts()).toHaveLength(1);
}

describe('coming back from Google', () => {
  it.each([
    { outcome: 'ok', message: OK },
    { outcome: 'cancelled', message: CANCELLED },
    { outcome: 'failed', message: FAILED },
    { outcome: 'scopes', message: SCOPES },
  ])('$outcome shows its message once and leaves the address', async ({ outcome, message }) => {
    const { open } = device();
    const { router } = open(back(outcome));

    await expectMessage(router, message);
    expect(router.state.location.pathname).toBe('/overview');
  });

  it('ok with the server unreachable says it signed in with Google', async () => {
    const { login, open, storage } = device();
    login.answerRefresh('no-connection');
    const { router } = open(back('ok'));

    await expectMessage(router, 'Signed in with Google.');
    expect(storage.get(NOTE_KEY)).not.toBeNull();
  });

  it('ok with no cookie says it did not work, and stays Local Only', async () => {
    const { login, open, storage } = device();
    login.answerRefresh({ status: 401 });
    const { router } = open(back('ok'));

    await expectMessage(router, FAILED);
    expect(storage.get(NOTE_KEY)).toBeNull();
    await act(() => router.navigate('/settings'));
    const card = await settingsCard();
    expect(card).not.toHaveTextContent('Manage Google Sync');
    expect(card).not.toHaveTextContent('Sign-in expired');
  });

  it('an unknown value is removed with no message', async () => {
    const { login, open } = device();
    const { router } = open(back('banana'));

    expect(await screen.findByRole('heading', { name: 'Your Money Overview' })).toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.search).toBe('?keep=1');
    });
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
    expect(toasts()).toEqual([]);
    expect(login.calls).toEqual([]);
  });

  it('cancelled leaves a signed-in Device signed in', async () => {
    const storage = signedInStorage();
    const { open } = device(storage);
    const { router } = open(back('cancelled'));

    await expectMessage(router, CANCELLED);
    await act(() => router.navigate('/settings'));
    expect(await within(await settingsCard()).findByText('Signed in')).toBeInTheDocument();
    expect(storage.get(NOTE_KEY)).toContain(PERSON);
  });

  it('works on a Device that has not finished Onboarding', async () => {
    const login = createFakeLoginPort();
    const { router } = renderApp({
      path: '/overview?sign-in=ok',
      start: memoryStart([], undefined, undefined, login),
    });

    expect(await screen.findByText(OK)).toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.search).not.toContain('sign-in');
    });
    expect(toasts()).toHaveLength(1);
    expect(login.count('refresh')).toBe(1);
  });
});
