import { entrySeed } from '@/db/testing';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dec } from './helpers/ledger-seed';
import { ONBOARDED } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SEED = [...ONBOARDED, ...entrySeed([dec('Eve', '2026-12-31'), dec('NewYear', '2027-01-01')])];

beforeEach(() => {
  startSummaryDay('2027-01-01T03:58:00Z'); // Dec 31, 23:58 in Halifax
});
afterEach(() => {
  endSummaryDay();
});

/** Moves the fake clock two minutes on, past local midnight. */
function crossMidnight() {
  act(() => {
    vi.advanceTimersByTime(2 * 60 * 1000);
  });
}

describe('Custom Report rolls over at midnight', () => {
  it('moves a rolling period to the new month', async () => {
    openSummary('/reports/custom?period=rp-this-month&view=list', SEED);
    expect(await screen.findByText('Eve')).toBeInTheDocument();
    expect(screen.queryByText('NewYear')).toBeNull();
    crossMidnight();
    expect(await screen.findByText('NewYear')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Eve')).toBeNull();
    });
  });

  it('keeps a fixed period where it is', async () => {
    openSummary('/reports/custom?period=ytd-2026-01-01_2026-12-31&view=list', SEED);
    expect(await screen.findByText('Eve')).toBeInTheDocument();
    crossMidnight();
    await screen.findAllByText('Eve');
    expect(screen.getByText('Eve')).toBeInTheDocument();
    expect(screen.queryByText('NewYear')).toBeNull();
  });
});
