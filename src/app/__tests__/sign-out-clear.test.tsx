import { createMemoryStorage } from '@/db/testing';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderApp } from './helpers/render-app';
import {
  blockedStorage,
  CLEAR_FAILED,
  clearableDevice,
  clearFromSettings,
  clearFromSignOutBox,
  DATA_BACKUP,
  findWelcome,
  flush,
} from './helpers/sign-out-app';
import { NOTE_KEY, SIGN_OUT_MARK } from './helpers/sign-in-app';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const RETURNED = '/overview?sign-in=ok';
const WAYS = [
  { from: 'Settings', path: '/settings', ready: 'Signed in', clear: clearFromSettings },
  {
    from: 'the sign-out box',
    path: DATA_BACKUP,
    ready: 'Signed in',
    clear: clearFromSignOutBox,
  },
];

describe.each(WAYS)('Clear This Device from $from', ({ path, ready, clear }) => {
  it('signs out once the data is cleared, and not before', async () => {
    const user = userEvent.setup();
    const { login, storage, start, holdClear } = clearableDevice();
    renderApp({ path, start });
    await screen.findByText(ready);
    const release = holdClear();

    await clear(user);

    await flush();
    expect(login.count('signOut')).toBe(0);
    expect(storage.get(NOTE_KEY)).not.toBeNull();

    release();
    expect(await findWelcome()).toBeInTheDocument();
    await waitFor(() => {
      expect(login.count('signOut')).toBe(1);
    });
    await flush();
    expect(storage.get(NOTE_KEY)).toBeNull();
    expect(storage.get(SIGN_OUT_MARK)).toBeNull();
    expect(login.count('signOut')).toBe(1);
  });
});

describe('Clear This Device and the sign-in', () => {
  it('stays signed in when clearing fails', async () => {
    const user = userEvent.setup();
    const { login, storage, control, start } = clearableDevice();
    const { router } = renderApp({ path: '/settings', start });
    await screen.findByText('Signed in');
    const note = storage.get(NOTE_KEY);
    control.clear = 'fail';

    await clearFromSettings(user);

    expect(await screen.findByText(CLEAR_FAILED)).toBeInTheDocument();
    await flush();
    expect(login.count('signOut')).toBe(0);
    expect(storage.get(NOTE_KEY)).toBe(note);
    expect(storage.get(SIGN_OUT_MARK)).toBeNull();
    await user.keyboard('{Escape}');
    await act(() => router.navigate(DATA_BACKUP));
    expect(await screen.findByText('Signed in')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Logout' })).toBeInTheDocument();
  });

  it('keeps the mark offline and sends the sign-out when the connection returns', async () => {
    const user = userEvent.setup();
    const { login, storage, start } = clearableDevice();
    login.goOffline();
    renderApp({ path: '/settings', start });
    await screen.findByText('Google Drive Offline');

    await clearFromSettings(user);

    expect(await findWelcome()).toBeInTheDocument();
    await flush();
    expect(storage.get(NOTE_KEY)).toBeNull();
    expect(storage.get(SIGN_OUT_MARK)).toBe('1');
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
  });

  it('signs out too when browser storage is blocked', async () => {
    const user = userEvent.setup();
    const { login, start } = clearableDevice(blockedStorage());
    const { router } = renderApp({ path: RETURNED, start });
    await screen.findByText('Signed in as person@example.com.');
    await act(() => router.navigate('/settings'));

    await clearFromSettings(user);

    expect(await findWelcome()).toBeInTheDocument();
    await waitFor(() => {
      expect(login.count('signOut')).toBe(1);
    });
  });

  it('signs out too during the held first refresh, with storage blocked', async () => {
    const user = userEvent.setup();
    const { login, start } = clearableDevice(blockedStorage());
    const release = login.hold('refresh');
    const { router } = renderApp({ path: RETURNED, start });
    await waitFor(() => {
      expect(login.count('refresh')).toBe(1);
    });
    await act(() => router.navigate('/settings'));

    await clearFromSettings(user);

    expect(await findWelcome()).toBeInTheDocument();
    await flush();
    expect(login.count('signOut')).toBe(0);
    release();
    await waitFor(() => {
      expect(login.count('signOut')).toBe(1);
    });
  });

  it('signs out too during the held first refresh, with storage working', async () => {
    const user = userEvent.setup();
    const { login, storage, start } = clearableDevice(createMemoryStorage());
    const release = login.hold('refresh');
    const { router } = renderApp({ path: RETURNED, start });
    await waitFor(() => {
      expect(login.count('refresh')).toBe(1);
    });
    await act(() => router.navigate('/settings'));

    await clearFromSettings(user);

    expect(await findWelcome()).toBeInTheDocument();
    release();
    await waitFor(() => {
      expect(login.count('signOut')).toBe(1);
    });
    await flush();
    expect(storage.get(NOTE_KEY)).toBeNull();
  });

  it('sends nothing on a Device that never signed in', async () => {
    const user = userEvent.setup();
    const { login, storage, start } = clearableDevice(createMemoryStorage());
    renderApp({ path: '/settings', start });

    await clearFromSettings(user);

    expect(await findWelcome()).toBeInTheDocument();
    await flush();
    expect(login.calls).toEqual([]);
    expect(storage.get(SIGN_OUT_MARK)).toBeNull();
  });
});
