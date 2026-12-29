import { FAKE_REFRESH_ANSWER } from '@/db/testing/fake-login-port';
import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { device, PERSON, signedInStorage } from './helpers/sign-in-app';
import {
  arrange,
  DATA,
  type DeviceState,
  namelessStorage,
  protectStorage,
  SIGN_IN_BUTTON,
  storageFor,
  syncSection,
} from './helpers/sign-in-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

beforeEach(protectStorage);

interface Row {
  state: DeviceState;
  words: string;
  logout: boolean;
  signIn: boolean;
}

const ROWS: readonly Row[] = [
  { state: 'checking', words: 'Checking your sign-in\u2026', logout: true, signIn: false },
  { state: 'signed-in', words: 'Signed in', logout: true, signIn: false },
  { state: 'offline', words: 'Signed in, but offline', logout: true, signIn: false },
  { state: 'expired', words: 'Sign-in expired', logout: true, signIn: true },
  { state: 'local-only', words: 'Local only', logout: false, signIn: true },
];

function expectButton(box: HTMLElement, name: string, shown: boolean) {
  expect(within(box).queryAllByRole('button', { name })).toHaveLength(shown ? 1 : 0);
}

describe('the Google Sync section of Data & Backup', () => {
  it.each(ROWS)('$state: heading, state words, email and buttons', async (row) => {
    const { login, open } = device(storageFor(row.state));
    arrange(login, row.state);
    open(DATA);
    const box = await syncSection();

    expect(await within(box).findByText(row.words)).toBeInTheDocument();
    const heading = screen.getByRole('heading', { name: 'Google Sync' });
    const backup = screen.getByText('Backup & Restore');
    expect(heading.compareDocumentPosition(backup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    if (row.state === 'local-only') expect(box).not.toHaveTextContent('@');
    else expect(box).toHaveTextContent(PERSON);
    expectButton(box, 'Logout', row.logout);
    expectButton(box, SIGN_IN_BUTTON, row.signIn);
  });

  it.each([
    { state: 'offline' as const, words: 'Signed in, but offline' },
    { state: 'expired' as const, words: 'Sign-in expired' },
  ])('$state with no email known: the email line is left out', async ({ state, words }) => {
    const { login, open } = device(namelessStorage());
    arrange(login, state);
    open(DATA);
    const box = await syncSection();

    expect(await within(box).findByText(words)).toBeInTheDocument();
    expect(box).not.toHaveTextContent('@');
    expect(box).not.toHaveTextContent('Signed in as');
    expectButton(box, 'Logout', true);
  });

  it.each([
    { name: '200', reply: { status: 200, body: FAKE_REFRESH_ANSWER }, words: 'Signed in' },
    { name: '401', reply: { status: 401 }, words: 'Sign-in expired' },
    { name: 'no connection', reply: 'no-connection' as const, words: 'Signed in, but offline' },
    { name: '403', reply: { status: 403 }, words: 'Signed in, but offline' },
    { name: '500', reply: { status: 500 }, words: 'Signed in, but offline' },
    { name: '502', reply: { status: 502 }, words: 'Signed in, but offline' },
    {
      name: '200 with a bad body',
      reply: { status: 200, body: { accessToken: 7 } },
      words: 'Signed in, but offline',
    },
  ])('an answer of $name reads "$words"', async ({ reply, words }) => {
    const { login, open } = device(signedInStorage());
    login.answerRefresh(reply);
    open(DATA);

    expect(await within(await syncSection()).findByText(words)).toBeInTheDocument();
  });
});
