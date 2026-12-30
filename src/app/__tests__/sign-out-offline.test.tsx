import { createMemoryStorage } from '@/db/testing';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DATA_BACKUP, flush, pages, signOut } from './helpers/sign-out-app';
import { NOTE_KEY, SIGN_OUT_MARK, STARTED_KEY } from './helpers/sign-in-app';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const RETURNED = '/overview?sign-in=ok';
const SIGNED_IN_MESSAGE = /Signed in as|Signed in with Google/;
const markOnly = () => createMemoryStorage({ [SIGN_OUT_MARK]: '1' });

/** A Device that signed out without a connection, then had its page closed. */
async function signedOutOffline() {
  const user = userEvent.setup();
  const device = pages();
  device.login.goOffline();
  const page = device.open(DATA_BACKUP);
  await screen.findByText('Signed in, but offline');
  await signOut(user);
  expect(await screen.findByText('Local only')).toBeInTheDocument();
  await flush();
  expect(device.storage.get(SIGN_OUT_MARK)).toBe('1');
  expect(device.storage.get(NOTE_KEY)).toBeNull();
  expect(device.login.calls).toEqual([]);
  page.unload();
  return device;
}

describe('sign out offline', () => {
  it('stays Local Only over a reload, then sends exactly one sign-out when online', async () => {
    const { login, storage, open } = await signedOutOffline();

    open(DATA_BACKUP);
    expect(await screen.findByText('Local only')).toBeInTheDocument();
    await flush();
    expect(login.calls).toEqual([]);

    act(() => {
      login.goOnline();
    });

    await waitFor(() => {
      expect(storage.get(SIGN_OUT_MARK)).toBeNull();
    });
    await flush();
    expect(login.count('signOut')).toBe(1);
    expect(login.count('refresh')).toBe(0);
    expect(screen.getByText('Local only')).toBeInTheDocument();
  });

  it('sends the sign-out at start when a mark is there and there is a connection', async () => {
    const { login, storage, open } = pages(markOnly());

    open(DATA_BACKUP);

    await waitFor(() => {
      expect(storage.get(SIGN_OUT_MARK)).toBeNull();
    });
    await flush();
    expect(login.count('signOut')).toBe(1);
    expect(login.count('refresh')).toBe(0);
    expect(screen.getByText('Local only')).toBeInTheDocument();
  });
});

describe('the sign-out mark and coming back from Google', () => {
  it('goes without a sign-out after a sign-in this Device started', async () => {
    const user = userEvent.setup();
    const { login, storage, open } = pages(markOnly());
    login.goOffline();
    const before = open(DATA_BACKUP);
    const signIn = await screen.findByRole('button', { name: 'Sign in with Google' });
    // Build plan §8: without a connection `signIn` stays in the app. No `online` event here,
    // or the waiting sign-out would be sent before the press.
    login.reconnectQuietly();
    await user.click(signIn);
    await waitFor(() => {
      expect(login.count('leave')).toBe(1);
    });
    expect(storage.get(STARTED_KEY)).toBe('1');
    expect(storage.get(SIGN_OUT_MARK)).toBe('1');
    before.unload();
    login.goOnline();

    const back = open(RETURNED);

    expect(await screen.findByText('Signed in as person@example.com.')).toBeInTheDocument();
    expect(storage.get(SIGN_OUT_MARK)).toBeNull();
    expect(login.count('signOut')).toBe(0);
    back.unload();

    open(DATA_BACKUP);
    expect(await screen.findByText('Signed in')).toBeInTheDocument();
    await flush();
    expect(login.count('signOut')).toBe(0);
  });

  it('wins over an old "signed in" address opened again', async () => {
    const { login, storage, open } = await signedOutOffline();
    login.goOnline();

    const { router } = open(RETURNED);

    await waitFor(() => {
      expect(storage.get(SIGN_OUT_MARK)).toBeNull();
    });
    await waitFor(() => {
      expect(router.state.location.search).toBe('');
    });
    await flush();
    expect(login.count('signOut')).toBe(1);
    expect(login.count('refresh')).toBe(0);
    expect(storage.get(NOTE_KEY)).toBeNull();
    expect(screen.queryByText(SIGNED_IN_MESSAGE)).not.toBeInTheDocument();

    await act(() => router.navigate(DATA_BACKUP));
    expect(await screen.findByText('Local only')).toBeInTheDocument();
  });
});
