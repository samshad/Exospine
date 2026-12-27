import type { StartupResult } from '@/db';
import { onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.restoreAllMocks();
  act(() => {
    onlineManager.setOnline(true);
  });
  vi.useRealTimers();
});

const goOffline = () => {
  act(() => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
  });
};

/** Opens New Entry with an amount and a Category; `entries()` counts the stored rows. */
async function openFilledEntry() {
  const start = memoryStart(ONBOARDED);
  let started: StartupResult | undefined;
  const view = renderApp({ path: '/entries', start: async () => (started ??= await start()) });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const [link] = await screen.findAllByRole('link', { name: 'New Entry' });
  if (!link) throw new Error('no link');
  await user.click(link);
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await user.type(await within(dialog).findByLabelText('Amount'), '12.50');
  await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
  const entries = async () => {
    if (started?.kind !== 'ready') throw new Error('not ready');
    const rows = await started.database.client.query<{ n: number }>(
      'SELECT COUNT(*) AS n FROM entries',
    );
    return rows[0]?.n;
  };
  const save = () => user.click(within(dialog).getByRole('button', { name: 'Save' }));
  return { ...view, entries, save };
}

describe('the connection drops while the app is open', () => {
  it('stores the Entry and closes the editor, still offline', async () => {
    const { entries, save } = await openFilledEntry();
    goOffline();
    await save();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
    });
    expect(await entries()).toBe(1);
    expect(onlineManager.isOnline()).toBe(false);
  });

  it('keeps an Entry saved offline when the app is closed before the connection is back', async () => {
    const { entries, save, unmount } = await openFilledEntry();
    goOffline();
    await save();
    unmount();
    await waitFor(async () => {
      expect(await entries()).toBe(1);
    });
    expect(onlineManager.isOnline()).toBe(false);
  });

  it('loads Accounts, opened for the first time offline', async () => {
    const { router } = renderApp({ path: '/entries', seed: ONBOARDED });
    await screen.findAllByRole('link', { name: 'New Entry' });
    goOffline();
    await act(async () => {
      await router.navigate('/accounts');
    });
    expect(await screen.findByText('Cash')).toBeInTheDocument();
  });
});
