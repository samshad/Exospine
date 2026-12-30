import {
  type KeyValueStore,
  type LoginPort,
  saveKeys,
  startDatabase,
  type TabOwnership,
} from '@/db';
import { createMemoryClient, createMemoryStorage, fixedOwnership } from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort, type FakeLoginPort } from '@/db/testing/fake-login-port';
import { act, screen, within } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';

import { memoryStart, ONBOARDED, renderApp } from './render-app';
import { isClear } from './restore-clear-app';
import { signedInStorage } from './sign-in-app';

export const DATA_BACKUP = '/settings/data-backup';
export const BOX_TITLE = 'Sign out of Google?';
export const BOX_TEXT =
  'Your data stays on this device. Your other devices may need to sign in again.';
export const CLEAR_FAILED = "Couldn't clear this device. Nothing was changed. Try again.";

type User = ReturnType<typeof userEvent.setup>;

/** Lets everything already answered reach the screen and storage. Real timers only. */
export const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

/**
 * One Device over several page loads. Unlike a bare `unmount`, `unload` also drops the old page's
 * `online` listeners, as closing a page does, so only the newest page hears the connection return.
 */
export function pages(storage = signedInStorage()) {
  const login = createFakeLoginPort();
  const open = (path: string) => {
    const stops: (() => void)[] = [];
    const port: LoginPort = {
      ...login,
      onOnline: (listener) => {
        const stop = login.onOnline(listener);
        stops.push(stop);
        return stop;
      },
    };
    const view = renderApp({ path, start: memoryStart(ONBOARDED, storage, undefined, port) });
    return {
      ...view,
      unload: () => {
        view.unmount();
        for (const stop of stops) stop();
      },
    };
  };
  return { login, storage, open };
}

/** A Device whose Clear This Device write can be held or refused. */
export function clearableDevice(
  storage: KeyValueStore = signedInStorage(),
  ownership: TabOwnership = fixedOwnership(),
  login: FakeLoginPort = createFakeLoginPort(),
) {
  const control: { clear: Promise<void> | 'fail' | null } = { clear: null };
  const start = () =>
    startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership,
      openClient: async () => {
        const real = await createMemoryClient();
        return {
          ...real,
          transaction: async (statements, options) => {
            if (isClear(statements)) {
              if (control.clear === 'fail') throw new Error('disk full');
              await control.clear;
            }
            return real.transaction(statements, options);
          },
        };
      },
      requestPersistence: () => Promise.resolve(),
      storage,
      login,
      drive: openFakeDrive,
    }).then(async (result) => {
      if (result.kind === 'ready') await seed(result.database);
      return result;
    });
  const holdClear = () => {
    let release = (): void => undefined;
    control.clear = new Promise((resolve) => {
      release = resolve;
    });
    return () => {
      release();
    };
  };
  return { login, storage, control, start, holdClear };
}

type Ready = Extract<Awaited<ReturnType<typeof startDatabase>>, { kind: 'ready' }>;

async function seed(database: Ready['database']) {
  const saved = await database.tracker.write(saveKeys.preference('seed'), ONBOARDED);
  if (!saved.saved) throw new Error('test seed was not saved');
}

/** Storage a browser blocks: every read is empty and every write does nothing. */
export function blockedStorage(): KeyValueStore {
  const nothing = () => undefined;
  return { ...createMemoryStorage(), get: () => null, set: nothing, remove: nothing };
}

export async function findBox(name: string) {
  return screen.findByText(name).then((title) => {
    const box = title.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]');
    if (box === null) throw new Error(`"${name}" is not in a dialog`);
    return box;
  });
}

export const openBoxes = () => [
  ...screen.queryAllByRole('dialog'),
  ...screen.queryAllByRole('alertdialog'),
];

export async function openSignOutBox(user: User) {
  await user.click(await screen.findByRole('button', { name: 'Logout' }));
  return findBox(BOX_TITLE);
}

export async function signOut(user: User) {
  const box = await openSignOutBox(user);
  await user.click(within(box).getByRole('button', { name: 'Sign out' }));
}

/** Confirms today's Clear This Device box, already open. */
export async function confirmClear(user: User) {
  await user.type(await screen.findByLabelText('Type CLEAR to confirm'), 'CLEAR');
  const box = await findBox('Clear this device?');
  await user.click(within(box).getByRole('button', { name: 'Clear This Device' }));
}

export async function clearFromSettings(user: User) {
  await user.click(await screen.findByRole('button', { name: 'Clear This Device' }));
  await confirmClear(user);
}

export async function clearFromSignOutBox(user: User) {
  const box = await openSignOutBox(user);
  await user.click(within(box).getByRole('button', { name: 'Clear This Device' }));
  await confirmClear(user);
}

export const findWelcome = () => screen.findByRole('heading', { name: /Welcome to Exospine/i });
