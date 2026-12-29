import { createMemoryStorage } from '@/db/testing';
import type { FakeLoginPort } from '@/db/testing/fake-login-port';
import { act, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { NOTE_KEY, signedInStorage } from './sign-in-app';

export const DATA = '/settings/data-backup';
export const SIGN_IN_BUTTON = 'Sign in with Google';
export const MANAGE = 'Manage Google Sync';

/** What the browser answers about storage protection: today's badge. Call before the render. */
export function answerStorage(kept: boolean) {
  Object.defineProperty(navigator, 'storage', {
    configurable: true,
    value: {
      persisted: vi.fn(() => Promise.resolve(kept)),
      persist: vi.fn(() => Promise.resolve(kept)),
    },
  });
}

export function protectStorage() {
  answerStorage(true);
}

export type DeviceState = 'local-only' | 'checking' | 'signed-in' | 'offline' | 'expired';

/** Storage for a Device in `state`; `arrange` sets what its login server answers. */
export function storageFor(state: DeviceState) {
  return state === 'local-only' ? createMemoryStorage() : signedInStorage();
}

export function arrange(login: FakeLoginPort, state: DeviceState) {
  if (state === 'checking') login.hold('refresh');
  if (state === 'offline') login.answerRefresh('no-connection');
  if (state === 'expired') login.answerRefresh({ status: 401 });
}

/** A note whose email and account id are both unknown. */
export function namelessStorage() {
  return createMemoryStorage({ [NOTE_KEY]: JSON.stringify({ email: null, accountId: null }) });
}

/** The Settings card: the widest box around its title that holds no other card's title. */
export async function settingsCard() {
  const title = { name: 'Data & Backup', level: 2 } as const;
  await screen.findByRole('heading', title);
  // The sign-in parts load lazily and replace the plain card, so take the card after that.
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
  let box: HTMLElement = screen.getByRole('heading', title);
  while (box.parentElement?.querySelectorAll('h2').length === 1) box = box.parentElement;
  return box;
}

/** The "Google Sync" block: the widest box around its heading that stops short of the next one. */
export async function syncSection() {
  let box: HTMLElement = await screen.findByRole('heading', { name: 'Google Sync' });
  const next = screen.getByText('Backup & Restore');
  while (box.parentElement !== null && !box.parentElement.contains(next)) box = box.parentElement;
  return box;
}

export const dataLinks = (box: HTMLElement) =>
  Array.from(box.querySelectorAll('a')).filter((link) => link.getAttribute('href') === DATA);

/** Every message on screen now. */
export const toasts = () =>
  Array.from(document.querySelectorAll('[data-sonner-toast]'), (toast) => toast.textContent);
