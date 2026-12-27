import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-01T03:58:00Z')); // Nov 30, 23:58 in Halifax
});
afterEach(() => {
  vi.useRealTimers();
});

/** Moves the fake clock two minutes on, past local midnight. */
function crossMidnight() {
  act(() => {
    vi.advanceTimersByTime(2 * 60 * 1000);
  });
}

describe('Account details roll over at midnight', () => {
  it('moves from the current Month to the next one when the user has not picked a period', async () => {
    renderApp({ path: '/accounts/default', seed: ONBOARDED });
    expect(await screen.findByText('Nov 2026')).toBeInTheDocument();

    crossMidnight();
    expect(await screen.findByText('Dec 2026')).toBeInTheDocument();
    expect(screen.queryByText('Nov 2026')).toBeNull();
  });

  it('keeps a period the user picked', async () => {
    renderApp({ path: '/accounts/default', seed: ONBOARDED });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByText('Nov 2026');
    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(await screen.findByText('Oct 2026')).toBeInTheDocument();

    crossMidnight();
    expect(screen.getByText('Oct 2026')).toBeInTheDocument();
    // The live day lets the user step on into December, and no further.
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    expect(await screen.findByText('Dec 2026')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next month' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('moves the Cycle holding today (bare cycle) to the next one at midnight', async () => {
    renderApp({ path: '/accounts/default?period=cycle', seed: ONBOARDED });
    expect(await screen.findByText('Nov 1, 2026 – Nov 30, 2026')).toBeInTheDocument();

    crossMidnight();
    expect(await screen.findByText('Dec 1, 2026 – Dec 31, 2026')).toBeInTheDocument();
  });

  it('keeps a past Cycle at midnight; a Cycle that has become past is written with its date', async () => {
    const { router } = renderApp({
      path: '/accounts/default?period=cycle-2026-10-01',
      seed: ONBOARDED,
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByText('Oct 1, 2026 – Oct 31, 2026');

    crossMidnight();
    expect(screen.getByText('Oct 1, 2026 – Oct 31, 2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next cycle' }));
    expect(await screen.findByText('Nov 1, 2026 – Nov 30, 2026')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?period=cycle-2026-11-01');
  });

  it('writes bare cycle when stepping back onto the current Cycle, which then rolls', async () => {
    const { router } = renderApp({
      path: '/accounts/default?period=cycle-2026-10-01',
      seed: ONBOARDED,
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByText('Oct 1, 2026 – Oct 31, 2026');
    await user.click(screen.getByRole('button', { name: 'Next cycle' }));
    expect(await screen.findByText('Nov 1, 2026 – Nov 30, 2026')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?period=cycle');

    crossMidnight();
    expect(await screen.findByText('Dec 1, 2026 – Dec 31, 2026')).toBeInTheDocument();
  });
});
