import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { LEDGER_SEED } from './helpers/ledger-seed';
import { renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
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

describe('Monthly Ledger states', () => {
  it('says the month has no entries, with its hint, and no table', async () => {
    renderApp({ path: '/reports?month=2026-01', seed: LEDGER_SEED });
    expect(await screen.findByText('No entries in January 2026')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Switch months, broaden book filters, or add an entry to populate the notebook journal.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'January 2026 Monthly Spending List (0 entries)' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('says the ledger could not load, and shows it after Retry', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const controlled = controlledStart(LEDGER_SEED);
    controlled.control.failReads = /FROM entries/;
    renderApp({ path: '/reports?month=2026-12', start: controlled.start });

    expect(await screen.findByText('Ledger unavailable')).toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('The monthly ledger could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();

    controlled.control.failReads = null;
    await act(async () => {
      await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    });
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.queryByText('Ledger unavailable')).toBeNull();
  });
});
