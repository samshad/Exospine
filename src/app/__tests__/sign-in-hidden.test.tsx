/** The real switch: nothing is mocked here. */
import { createMemoryStorage } from '@/db/testing';
import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { device, NOTE_KEY, signedInStorage } from './helpers/sign-in-app';
import {
  arrange,
  DATA,
  dataLinks,
  MANAGE,
  namelessStorage,
  protectStorage,
  settingsCard,
  SIGN_IN_BUTTON,
  syncSection,
} from './helpers/sign-in-screen';

beforeEach(protectStorage);

async function expectNothingOnSettings() {
  const card = await settingsCard();
  expect(await within(card).findByText('Protected')).toBeInTheDocument();
  expect(dataLinks(card)).toHaveLength(1);
  expect(card).not.toHaveTextContent(MANAGE);
  expect(card).not.toHaveTextContent('Signed in');
  expect(screen.queryByRole('button', { name: SIGN_IN_BUTTON })).not.toBeInTheDocument();
}

async function expectNothingOnData() {
  expect(await screen.findByText('Backup & Restore')).toBeInTheDocument();
  // Nothing visible marks a hidden sign-in part as loaded, so give it its turn before looking.
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
  expect(screen.queryByRole('heading', { name: 'Google Sync' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Logout' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: SIGN_IN_BUTTON })).not.toBeInTheDocument();
  expect(screen.queryByText('Local only')).not.toBeInTheDocument();
}

describe('before sign-in is offered', () => {
  it('a Local Only Device sees today\u2019s card and no sign-in control', async () => {
    const { open } = device();
    const { router } = open('/settings');
    await expectNothingOnSettings();

    await act(() => router.navigate(DATA));

    await expectNothingOnData();
  });

  it.each([
    { state: 'signed-in' as const, words: 'Signed in' },
    { state: 'expired' as const, words: 'Sign-in expired' },
  ])('a Device with a note shows them when $state', async ({ state, words }) => {
    const { login, open } = device(signedInStorage());
    arrange(login, state);
    const { router } = open('/settings');
    const card = await settingsCard();
    expect(await within(card).findByText(words)).toBeInTheDocument();
    expect(dataLinks(card)[0]).toHaveTextContent(MANAGE);

    await act(() => router.navigate(DATA));

    const box = await syncSection();
    expect(await within(box).findByText(words)).toBeInTheDocument();
    expect(within(box).getByRole('button', { name: 'Logout' })).toBeInTheDocument();
  });

  it('checking with no email known shows nothing, until the answer comes', async () => {
    const { login, open } = device(namelessStorage());
    const release = login.hold('refresh');
    const { router } = open('/settings');
    await waitFor(() => {
      expect(login.count('refresh')).toBe(1);
    });
    await expectNothingOnSettings();
    await act(() => router.navigate(DATA));
    await expectNothingOnData();

    release();

    expect(await within(await syncSection()).findByText('Signed in')).toBeInTheDocument();
  });
});

describe('a Device that never signed in', () => {
  it('sends nothing to the login server, page after page and when the connection returns', async () => {
    const storage = createMemoryStorage();
    const { login, open } = device(storage);
    const { router } = open('/overview');
    expect(await screen.findByRole('heading', { name: 'Your Money Overview' })).toBeInTheDocument();
    for (const path of ['/entries', '/settings', DATA, '/overview', DATA]) {
      await act(() => router.navigate(path));
      await waitFor(() => {
        expect(router.state.location.pathname).toBe(path);
      });
    }
    await expectNothingOnData();

    act(() => {
      login.goOnline();
    });
    await act(() => router.navigate('/settings'));
    await expectNothingOnSettings();

    expect(login.calls).toEqual([]);
    expect(storage.get(NOTE_KEY)).toBeNull();
  });
});
