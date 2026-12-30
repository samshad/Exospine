/**
 * Plan §11 Texts and SRS 02 §5.3.17 (QB2): "Sign in with Google" pressed offline says so and stays
 * in the app. Every place with that button: Settings, Data & Backup, the banner.
 */
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { FakeLoginPort } from '../../db/testing/fake-login-port';
import { entryStatement } from '../../db/__tests__/helpers/sync-data';
import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import { device } from './helpers/sign-in-app';
import { settingsCard, SIGN_IN_BUTTON, syncSection } from './helpers/sign-in-screen';
import { expired } from './helpers/sync-notice-states';
import { DATA, noticeLine, openApp, pageDrawn, SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

const OFFLINE = 'Google Drive is unavailable while offline';

const signInIn = (box: HTMLElement) =>
  within(box).findByRole('button', { name: SIGN_IN_BUTTON }, SLOW);

/**
 * Offline, the press says so and nothing leaves for Google. Back online, the same button does
 * leave: so the press was not simply lost.
 */
async function refusedOffline(
  login: FakeLoginPort,
  button: () => Promise<HTMLElement>,
  path: () => string,
) {
  const user = userEvent.setup();
  const found = await button();
  const before = path();
  login.goOffline();
  expect(screen.queryByText(OFFLINE)).not.toBeInTheDocument();

  await user.click(found);

  expect(await screen.findByText(OFFLINE, {}, SLOW)).toBeVisible();
  expect(login.count('leave')).toBe(0);
  expect(path()).toBe(before);

  login.goOnline();
  await user.click(await button());

  await vi.waitFor(() => {
    expect(login.count('leave')).toBe(1);
  }, SLOW);
}

describe('§11 "Sign in with Google" while offline', () => {
  it.each([
    { where: 'the Settings card', path: '/settings', box: settingsCard },
    { where: 'Data & Backup', path: DATA, box: syncSection },
  ])('on $where of a Device that never signed in', async ({ path, box }) => {
    const one = device();
    const view = one.open(path);

    await refusedOffline(
      one.login,
      async () => signInIn(await box()),
      () => view.router.state.location.pathname,
    );
  });

  it('on Data & Backup of a tied Device that is signed out', async () => {
    const b = await world.device({ seed: [entryStatement('rent')] });
    await b.database.session.signOut();
    await b.quiet();
    const app = await openApp(b, DATA);

    await refusedOffline(
      b.login,
      async () => signInIn(await syncSection()),
      () => app.router.state.location.pathname,
    );
  });

  it('in the banner after the sign-in expired', async () => {
    const { b } = await expired(world);
    const app = await openApp(b, '/');
    await pageDrawn();

    await refusedOffline(
      b.login,
      async () => {
        const buttons = await screen.findAllByRole('button', { name: SIGN_IN_BUTTON }, SLOW);
        expect(buttons).toHaveLength(1);
        const [only] = buttons as [HTMLElement];
        expect(noticeLine(only)).toHaveTextContent('Sign-in expired');
        return only;
      },
      () => app.router.state.location.pathname,
    );
  });
});
