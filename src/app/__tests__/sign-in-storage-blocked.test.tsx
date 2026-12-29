import type { KeyValueStore } from '@/db';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import { act, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { PERSON } from './helpers/sign-in-app';
import {
  DATA,
  protectStorage,
  settingsCard,
  SIGN_IN_BUTTON,
  syncSection,
} from './helpers/sign-in-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

beforeEach(protectStorage);

/** As the browser's own store behaves when storage is blocked: nothing is read or kept. */
const BLOCKED: KeyValueStore = {
  get: () => null,
  set: () => undefined,
  remove: () => undefined,
  onChange: () => () => undefined,
};

describe('browser storage blocked', () => {
  it('signs in and stays so until the reload, then is Local Only', async () => {
    const login = createFakeLoginPort();
    const open = (path: string) =>
      renderApp({ path, start: memoryStart(ONBOARDED, BLOCKED, undefined, login) });

    const first = open('/overview?sign-in=ok');
    expect(await screen.findByText(`Signed in as ${PERSON}.`)).toBeInTheDocument();
    await act(() => first.router.navigate('/settings'));
    expect(await screen.findByText('Signed in')).toBeInTheDocument();
    await act(() => first.router.navigate(DATA));
    const box = await syncSection();
    expect(within(box).getByText('Signed in')).toBeInTheDocument();
    expect(box).toHaveTextContent(PERSON);
    first.unmount();

    const second = open('/settings');

    const card = await settingsCard();
    expect(await within(card).findByRole('button', { name: SIGN_IN_BUTTON })).toBeInTheDocument();
    expect(card).not.toHaveTextContent(PERSON);
    await act(() => second.router.navigate(DATA));
    expect(await within(await syncSection()).findByText('Local only')).toBeInTheDocument();
    expect(login.count('refresh')).toBe(1);
  });
});
