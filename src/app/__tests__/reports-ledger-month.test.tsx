import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LEDGER_SEED } from './helpers/ledger-seed';
import { renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-01T03:58:00Z')); // Nov 30, 23:58 in Halifax
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.useRealTimers();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

function open(path: string) {
  const rendered = renderApp({
    path,
    seed: LEDGER_SEED,
  });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const monthHeading = (month: string) =>
  screen.findByRole('heading', { name: new RegExp(`^${month} Monthly Spending List`) });

describe('Monthly Ledger month', () => {
  it('steps with the arrows and writes ?month= by replacing the address', async () => {
    const { router, user } = open('/reports');
    await monthHeading('November 2026');
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    await monthHeading('December 2026');
    expect(router.state.location.search).toBe('?month=2026-12');
    expect(router.state.historyAction).toBe('REPLACE');
    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    await monthHeading('October 2026');
    expect(router.state.location.search).toBe('?month=2026-10');
  });

  it('jumps to a month picked in the month picker', async () => {
    const { router, user } = open('/reports');
    await user.click(await screen.findByRole('button', { name: 'November 2026' }));
    fireEvent.change(await screen.findByLabelText('November 2026'), {
      target: { value: '2026-03' },
    });
    await monthHeading('March 2026');
    expect(router.state.location.search).toBe('?month=2026-03');
  });

  it('reads ?month= on a reload', async () => {
    open('/reports?month=2026-12');
    await monthHeading('December 2026');
    expect(screen.getByText('Coffee')).toBeInTheDocument();
  });

  it('follows today across midnight when no month is chosen', async () => {
    const { router } = open('/reports');
    await monthHeading('November 2026');
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    await monthHeading('December 2026');
    expect(router.state.location.search).toBe('');
  });

  it('keeps a picked month across midnight', async () => {
    const { user } = open('/reports');
    await monthHeading('November 2026');
    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    await monthHeading('October 2026');
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(await monthHeading('October 2026')).toBeInTheDocument();
  });
});
