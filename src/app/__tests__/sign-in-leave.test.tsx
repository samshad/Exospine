import { createMemoryClient } from '@/db/testing';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { STARTED_KEY } from './helpers/sign-in-app';
import {
  arrange,
  DATA,
  type DeviceState,
  protectStorage,
  settingsCard,
  SIGN_IN_BUTTON,
  storageFor,
  syncSection,
} from './helpers/sign-in-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const STILL_SAVING = 'Exospine is still saving. Try again in a moment.';

beforeEach(() => {
  protectStorage();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** A Device on Settings whose writes can be held in flight. */
async function onSettings(state: DeviceState) {
  const writes: { held: Promise<void> | null } = { held: null };
  const login = createFakeLoginPort();
  arrange(login, state);
  const storage = storageFor(state);
  const openClient = async () => {
    const client = await createMemoryClient();
    return {
      ...client,
      transaction: async (...args: Parameters<typeof client.transaction>) => {
        await writes.held;
        return client.transaction(...args);
      },
    };
  };
  const { router } = renderApp({
    path: '/settings',
    start: memoryStart(ONBOARDED, storage, openClient, login),
  });
  await within(await settingsCard()).findByText(
    state === 'expired' ? 'Sign-in expired' : 'Protected',
  );
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const hold = () => {
    let release = (): void => undefined;
    writes.held = new Promise((resolve) => {
      release = resolve;
    });
    return () => {
      release();
    };
  };
  return { login, storage, router, user, hold };
}

type Device = Awaited<ReturnType<typeof onSettings>>;

const PLACES = [
  { name: 'the card', state: 'local-only' as const, section: false },
  { name: 'the section', state: 'local-only' as const, section: true },
  { name: 'the expired state', state: 'expired' as const, section: true },
];

/** The button at one of the three places. */
async function button({ router }: Device, section: boolean) {
  if (section) await act(() => router.navigate(DATA));
  const box = section ? await syncSection() : await settingsCard();
  return within(box).findByRole('button', { name: SIGN_IN_BUTTON });
}

const toggle = async ({ user }: Device) =>
  user.click(await screen.findByRole('switch', { name: /Auto-add titles/i }));

describe.each(PLACES)('"Sign in with Google" from $name', ({ state, section }) => {
  it('leaves for Google once', async () => {
    const page = await onSettings(state);

    await page.user.click(await button(page, section));
    await pass(6_000);

    expect(page.login.count('leave')).toBe(1);
    expect(page.storage.get(STARTED_KEY)).toBe('1');
    expect(screen.queryByText(STILL_SAVING)).not.toBeInTheDocument();
  });

  it('stays when a save does not finish, also after it finishes later', async () => {
    const page = await onSettings(state);
    const release = page.hold();
    await toggle(page);

    await page.user.click(await button(page, section));
    await pass(3_000);
    expect(screen.queryByText(STILL_SAVING)).not.toBeInTheDocument();
    await pass(2_500);
    expect(await screen.findByText(STILL_SAVING)).toBeInTheDocument();
    expect(page.login.count('leave')).toBe(0);

    release();
    await pass(10_000);

    expect(page.login.count('leave')).toBe(0);
    expect(page.storage.get(STARTED_KEY)).toBeNull();
  });

  it('waits for a save that finishes within 5 seconds, then leaves', async () => {
    const page = await onSettings(state);
    const release = page.hold();
    await toggle(page);

    await page.user.click(await button(page, section));
    await pass(3_000);
    expect(page.login.count('leave')).toBe(0);

    release();
    await pass(500);

    expect(page.login.count('leave')).toBe(1);
    await pass(6_000);
    expect(screen.queryByText(STILL_SAVING)).not.toBeInTheDocument();
  });
});
