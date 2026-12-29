import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  BOX_TEXT,
  BOX_TITLE,
  DATA_BACKUP,
  findBox,
  flush,
  openBoxes,
  openSignOutBox,
  pages,
} from './helpers/sign-out-app';
import { NOTE_KEY, PERSON, SIGN_OUT_MARK } from './helpers/sign-in-app';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

describe('the sign-out box', () => {
  it('asks with the title, the text and the three buttons of the spec', async () => {
    const user = userEvent.setup();
    pages().open(DATA_BACKUP);
    await screen.findByText('Signed in');

    const box = await openSignOutBox(user);

    expect(within(box).getByRole('heading', { name: BOX_TITLE })).toBeInTheDocument();
    expect(within(box).getByText(BOX_TEXT)).toBeInTheDocument();
    const names = within(box)
      .getAllByRole('button')
      .map((button) => button.textContent)
      .sort();
    // "Close" is the corner button every shared dialog has; the other three are the spec's.
    expect(names).toEqual(['Cancel', 'Clear This Device', 'Close', 'Sign out']);
  });

  it('changes nothing on "Cancel"', async () => {
    const user = userEvent.setup();
    const { login, storage, open } = pages();
    const { router } = open(DATA_BACKUP);
    await screen.findByText('Signed in');
    const note = storage.get(NOTE_KEY);
    const box = await openSignOutBox(user);

    await user.click(within(box).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(openBoxes()).toHaveLength(0);
    });
    await flush();
    expect(screen.getByText('Signed in')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Logout' })).toBeInTheDocument();
    expect(storage.get(NOTE_KEY)).toBe(note);
    expect(storage.get(SIGN_OUT_MARK)).toBeNull();
    expect(login.count('signOut')).toBe(0);
    expect(router.state.location.pathname).toBe(DATA_BACKUP);
  });

  it('gives way to the Clear This Device box, one box at a time', async () => {
    const user = userEvent.setup();
    pages().open(DATA_BACKUP);
    await screen.findByText('Signed in');
    const box = await openSignOutBox(user);

    await user.click(within(box).getByRole('button', { name: 'Clear This Device' }));

    await findBox('Clear this device?');
    expect(screen.getByLabelText('Type CLEAR to confirm')).toBeInTheDocument();
    await waitFor(() => {
      expect(openBoxes()).toHaveLength(1);
    });
    expect(screen.queryByText(BOX_TITLE)).not.toBeInTheDocument();
  });
});

describe('"Logout" on Data & Backup', () => {
  it.each([
    ['checking', 'Checking your sign-in…', null],
    ['signed in', 'Signed in', { status: 200 }],
    ['offline', 'Signed in, but offline', { status: 502 }],
    ['expired', 'Sign-in expired', { status: 401 }],
  ])('opens the box while %s', async (_name, words, reply) => {
    const user = userEvent.setup();
    const { login, open } = pages();
    if (reply === null) login.hold('refresh');
    else if (reply.status !== 200) login.answerRefresh(reply);
    open(DATA_BACKUP);
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.getByText(PERSON, { exact: false })).toBeInTheDocument();

    const box = await openSignOutBox(user);

    expect(box).toBe(await findBox(BOX_TITLE));
    expect(within(box).getByRole('button', { name: 'Sign out' })).toBeEnabled();
  });
});
