import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { device, PERSON } from './helpers/sign-in-app';
import {
  answerStorage,
  arrange,
  dataLinks,
  type DeviceState,
  MANAGE,
  namelessStorage,
  protectStorage,
  settingsCard,
  SIGN_IN_BUTTON,
  storageFor,
} from './helpers/sign-in-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

beforeEach(protectStorage);

interface Row {
  state: DeviceState;
  badge: string;
  email: boolean;
}

const MANAGED: readonly Row[] = [
  { state: 'checking', badge: 'Protected', email: true },
  { state: 'signed-in', badge: 'Signed in', email: true },
  { state: 'offline', badge: 'Google Drive Offline', email: true },
  { state: 'expired', badge: 'Sign-in expired', email: true },
];

async function openCard(state: DeviceState, storage = storageFor(state)) {
  const { login, open } = device(storage);
  arrange(login, state);
  open('/settings');
  await settingsCard();
  await waitFor(() => {
    expect(login.count('refresh')).toBe(state === 'local-only' ? 0 : 1);
  });
  return settingsCard();
}

describe('the Settings card', () => {
  it.each(MANAGED)('$state: badge, email and the link to Data & Backup', async (row) => {
    const card = await openCard(row.state);

    expect(await within(card).findByText(row.badge)).toBeInTheDocument();
    await waitFor(() => {
      expect(dataLinks(card)).toHaveLength(1);
      expect(dataLinks(card)[0]).toHaveTextContent(MANAGE);
    });
    expect(card).toHaveTextContent(`Signed in as ${PERSON}`);
    const signIn = within(card).queryByRole('button', { name: SIGN_IN_BUTTON });
    expect(signIn).not.toBeInTheDocument();
    expect(screen.queryByText('Google Drive Synced')).not.toBeInTheDocument();
  });

  it.each([
    { kept: true, badge: 'Protected' },
    { kept: false, badge: 'Not protected' },
  ])('local only, $badge: the badge, the link, and the button beside it', async (row) => {
    answerStorage(row.kept);
    const card = await openCard('local-only');

    const signIn = await within(card).findByRole('button', { name: SIGN_IN_BUTTON });
    expect(signIn.closest('a')).toBeNull();
    expect(await within(card).findByText(row.badge)).toBeInTheDocument();
    expect(dataLinks(card)).toHaveLength(1);
    expect(dataLinks(card)[0]?.querySelector('button')).toBeNull();
    expect(card).not.toHaveTextContent(MANAGE);
    expect(card).not.toHaveTextContent('Signed in as');
    expect(screen.queryByText('Google Drive Synced')).not.toBeInTheDocument();
  });

  it.each([
    { state: 'offline' as const, badge: 'Google Drive Offline' },
    { state: 'expired' as const, badge: 'Sign-in expired' },
  ])('$state with no email known: the email line is left out', async ({ state, badge }) => {
    const card = await openCard(state, namelessStorage());

    expect(await within(card).findByText(badge)).toBeInTheDocument();
    expect(dataLinks(card)[0]).toHaveTextContent(MANAGE);
    expect(card).not.toHaveTextContent('Signed in as');
  });
});
