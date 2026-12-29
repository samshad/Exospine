import { act, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { device, signedInStorage } from './helpers/sign-in-app';
import { arrange, DATA, protectStorage, settingsCard, syncSection } from './helpers/sign-in-screen';

beforeEach(protectStorage);

/** Start-up is over once the card shows its badge. */
async function started(state: 'signed-in' | 'offline' | 'expired', badge: string) {
  const { login, open } = device(signedInStorage());
  arrange(login, state);
  const { router } = open('/settings');
  expect(await within(await settingsCard()).findByText(badge)).toBeInTheDocument();
  expect(login.count('refresh')).toBe(1);
  return { login, router };
}

/** Lets anything already under way finish. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

describe('when the login server is asked again', () => {
  it.each([
    { state: 'expired' as const, badge: 'Sign-in expired' },
    { state: 'offline' as const, badge: 'Google Drive Offline' },
  ])('opening Data & Backup asks again when $state', async ({ state, badge }) => {
    const { login, router } = await started(state, badge);

    await act(() => router.navigate(DATA));
    await syncSection();
    await settle();

    expect(login.count('refresh')).toBe(2);
  });

  it('asks no more while the token can be reused', async () => {
    const { login, router } = await started('signed-in', 'Signed in');

    await act(() => router.navigate(DATA));
    await syncSection();
    act(() => {
      login.goOnline();
    });
    await settle();

    expect(login.count('refresh')).toBe(1);
  });

  it('asks again when the connection returns while offline', async () => {
    const { login } = await started('offline', 'Google Drive Offline');
    login.answerRefresh({
      status: 200,
      body: {
        accessToken: 'token',
        expiresIn: 3600,
        email: 'back@example.com',
        accountId: 'account-1',
      },
    });

    act(() => {
      login.goOnline();
    });

    expect(await screen.findByText('Signed in')).toBeInTheDocument();
    expect(login.count('refresh')).toBe(2);
  });
});
