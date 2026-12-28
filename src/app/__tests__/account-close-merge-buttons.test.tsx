/** A8 (#696): which Close and Merge buttons an open, a closed and the built-in Account offer. */
import { DEFAULT_ACCOUNT_ID } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { account } from './helpers/bin-app';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const SEED = [...ONBOARDED, account('chq', 'Chequing'), account('old', 'Old card', true)];
const WATCHED = ['Close', 'Close account', 'Merge into…', 'Delete', "Why can't I delete?"];
const NOTE = "Cash is your built-in account and can't be closed or deleted.";

/** The watched buttons on screen, in page order, with whether each can be pressed. */
function buttons(): string[] {
  return screen
    .queryAllByRole('button')
    .filter((button) => WATCHED.includes(button.textContent.trim()))
    .map((button) =>
      button.hasAttribute('disabled')
        ? `${button.textContent.trim()} (off)`
        : button.textContent.trim(),
    );
}

describe('Close and Merge on the Account page', () => {
  it('offers Close, Merge and Delete on an open Account', async () => {
    renderApp({ path: '/accounts/chq', seed: SEED });
    await screen.findByRole('button', { name: 'Delete' });
    expect(buttons()).toEqual(['Close', 'Merge into…', 'Delete']);
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('offers none of them on a closed Account', async () => {
    renderApp({ path: '/accounts/old', seed: SEED });
    expect(await screen.findByRole('link', { name: 'Account info' })).toBeVisible();
    expect(await screen.findByText('Balance')).toBeVisible();
    expect(buttons()).toEqual([]);
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it('shows the note in place of them on the built-in Account', async () => {
    renderApp({ path: `/accounts/${DEFAULT_ACCOUNT_ID}`, seed: SEED });
    expect(await screen.findByText(NOTE)).toBeVisible();
    expect(buttons()).toEqual([]);
  });
});

describe('Close and Merge on the Account cards', () => {
  it('has Close on an open card, off on the built-in one, none on a closed one', async () => {
    renderApp({ path: '/accounts', seed: SEED });
    const card = async (name: string) => {
      const found = (await screen.findByRole('heading', { name })).closest('li');
      if (found === null) throw new Error('no card');
      return within(found);
    };
    const close = { name: 'Close account' };
    expect((await card('Chequing')).getByRole('button', close)).toBeEnabled();
    expect((await card('Cash')).getByRole('button', close)).toBeDisabled();
    expect((await card('Old card')).queryByRole('button', close)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Merge into…' })).toBeNull();
  });
});
