import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const ORIGINAL_DAY = 'Mark as paid on original day';

function sharedStart() {
  let opened: Awaited<ReturnType<ReturnType<typeof memoryStart>>> | undefined;
  const base = memoryStart(ONBOARDED);
  return async () => (opened ??= await base());
}

describe('Settings > Entries > Scheduled entries', () => {
  it('shows three switches with their defaults under the synced caption (story 101)', async () => {
    renderApp({ path: '/settings', seed: ONBOARDED });

    expect(await screen.findByRole('heading', { name: 'Scheduled entries' })).toBeInTheDocument();
    expect(screen.getByText('Synced across your devices')).toBeInTheDocument();
    const state = (name: string) =>
      screen.getByRole('switch', { name }).getAttribute('aria-checked');
    await vi.waitFor(() => {
      expect(state('Automatically pay Subscriptions')).toBe('true');
    });
    expect(state('Automatically pay Upcoming')).toBe('false');
    expect(state('Automatically pay Repeating')).toBe('false');
  });

  it('keeps a switch after a reload and flashes Saved (story 101)', async () => {
    const user = userEvent.setup();
    const shared = sharedStart();
    const first = renderApp({ path: '/settings', start: shared });

    const toggle = await screen.findByRole('switch', { name: 'Automatically pay Upcoming' });
    await user.click(toggle);
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    first.unmount();

    renderApp({ path: '/settings', start: shared });
    const reloaded = await screen.findByRole('switch', { name: 'Automatically pay Upcoming' });
    await vi.waitFor(() => {
      expect(reloaded).toHaveAttribute('aria-checked', 'true');
    });
  });

  it('shows Mark as paid on original day, on, only while a switch is on (story 102)', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings', seed: ONBOARDED });

    const original = await screen.findByRole('switch', { name: ORIGINAL_DAY });
    expect(original).toHaveAttribute('aria-checked', 'true');
    expect(
      screen.getByText("Keep the scheduled entry's due date instead of today's date."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Automatically pay Subscriptions' }));
    await vi.waitFor(() => {
      expect(screen.queryByRole('switch', { name: ORIGINAL_DAY })).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('switch', { name: 'Automatically pay Repeating' }));
    expect(await screen.findByRole('switch', { name: ORIGINAL_DAY })).toBeInTheDocument();
  });

  it('keeps Mark as paid on original day off after a reload (story 102)', async () => {
    const user = userEvent.setup();
    const shared = sharedStart();
    const first = renderApp({ path: '/settings', start: shared });

    await user.click(await screen.findByRole('switch', { name: ORIGINAL_DAY }));
    await screen.findByText('Saved');
    first.unmount();

    renderApp({ path: '/settings', start: shared });
    const reloaded = await screen.findByRole('switch', { name: ORIGINAL_DAY });
    await vi.waitFor(() => {
      expect(reloaded).toHaveAttribute('aria-checked', 'false');
    });
  });
});
