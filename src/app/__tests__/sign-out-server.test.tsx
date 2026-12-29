import { FAKE_REFRESH_ANSWER } from '@/db/testing/fake-login-port';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DATA_BACKUP, flush, openSignOutBox, pages, signOut } from './helpers/sign-out-app';
import { NOTE_KEY, PERSON, SIGN_OUT_MARK } from './helpers/sign-in-app';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

describe('sign out online', () => {
  it('is Local Only at once, while the sign-out call is still under way', async () => {
    const user = userEvent.setup();
    const { login, storage, open } = pages();
    const release = login.hold('signOut');
    open(DATA_BACKUP);
    await screen.findByText('Signed in');

    await signOut(user);

    expect(await screen.findByText('Local only')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Logout' })).not.toBeInTheDocument();
    expect(screen.queryByText(PERSON, { exact: false })).not.toBeInTheDocument();
    expect(storage.get(NOTE_KEY)).toBeNull();
    expect(storage.get(SIGN_OUT_MARK)).toBe('1');
    await waitFor(() => {
      expect(login.count('signOut')).toBe(1);
    });

    release();
    await waitFor(() => {
      expect(storage.get(SIGN_OUT_MARK)).toBeNull();
    });
    expect(screen.getByText('Local only')).toBeInTheDocument();
    expect(login.count('signOut')).toBe(1);
  });

  it.each([
    ['204', { status: 204 }, null],
    ['403', { status: 403 }, '1'],
    ['500', { status: 500 }, '1'],
    ['no connection', 'no-connection' as const, '1'],
  ])('after %s leaves the mark as expected', async (_name, reply, mark) => {
    const user = userEvent.setup();
    const { login, storage, open } = pages();
    login.answerSignOut(reply);
    open(DATA_BACKUP);
    await screen.findByText('Signed in');

    await signOut(user);

    await waitFor(() => {
      expect(login.count('signOut')).toBe(1);
    });
    await flush();
    expect(storage.get(SIGN_OUT_MARK)).toBe(mark);
    expect(storage.get(NOTE_KEY)).toBeNull();
    expect(screen.getByText('Local only')).toBeInTheDocument();
  });

  it('sends one sign-out when "Sign out" is pressed twice quickly', async () => {
    const user = userEvent.setup();
    const { login, storage, open } = pages();
    const release = login.hold('signOut');
    open(DATA_BACKUP);
    await screen.findByText('Signed in');
    const box = await openSignOutBox(user);
    const button = within(box).getByRole('button', { name: 'Sign out' });

    act(() => {
      button.click();
      button.click();
    });

    await flush();
    release();
    await waitFor(() => {
      expect(storage.get(SIGN_OUT_MARK)).toBeNull();
    });
    await flush();
    expect(login.count('signOut')).toBe(1);
  });
});

describe('sign out while a refresh is under way', () => {
  it('is sent after the refresh, and the late answer changes nothing', async () => {
    const user = userEvent.setup();
    const { login, storage, open } = pages();
    login.answerRefresh({
      status: 200,
      body: { ...FAKE_REFRESH_ANSWER, email: 'late@example.com' },
    });
    const release = login.hold('refresh');
    open(DATA_BACKUP);
    await screen.findByText('Checking your sign-in…');

    await signOut(user);

    expect(await screen.findByText('Local only')).toBeInTheDocument();
    await flush();
    expect(login.count('refresh')).toBe(1);
    expect(login.count('signOut')).toBe(0);

    release();
    await waitFor(() => {
      expect(storage.get(SIGN_OUT_MARK)).toBeNull();
    });
    await flush();
    expect(login.calls.map((made) => made.call)).toEqual(['refresh', 'signOut']);
    expect(screen.getByText('Local only')).toBeInTheDocument();
    expect(screen.queryByText('late@example.com', { exact: false })).not.toBeInTheDocument();
    expect(storage.get(NOTE_KEY)).toBeNull();
  });
});
