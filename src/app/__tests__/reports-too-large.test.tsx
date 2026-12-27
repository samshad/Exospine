import { entrySeed } from '@/db/testing';
import * as downloadMod from '@/shared/lib/download-csv';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED } from './helpers/render-app';
import { block, endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';
import { huge, notices, TOO_LARGE } from './helpers/too-large-data';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SEED = [...ONBOARDED, ...entrySeed([huge('big-a'), huge('big-b')])];

beforeEach(() => {
  startSummaryDay();
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

describe('Reports too large', () => {
  it('shows Too large to show on the ledger totals with one notice', async () => {
    openSummary('/reports?month=2026-12', SEED);
    const totals = await screen.findByRole('group', { name: 'Summary' });
    await waitFor(() => {
      expect(within(totals).getAllByText(TOO_LARGE).length).toBeGreaterThan(0);
    });
    expect(notices()).toHaveLength(1);
  });

  it('shows Too large to show on Summary figures with one notice', async () => {
    openSummary('/reports/summary', SEED);
    const cad = within(await block('CAD'));
    await waitFor(() => {
      expect(cad.getAllByText(TOO_LARGE).length).toBeGreaterThan(0);
    });
    expect(notices()).toHaveLength(1);
  });

  it('writes too-large in the Summary file, never a number or an empty cell', async () => {
    const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
    const { user } = openSummary('/reports/summary', SEED);
    await block('CAD');
    await user.click(await screen.findByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(download).toHaveBeenCalledTimes(1);
    });
    const line = (download.mock.calls[0]?.[1] ?? '').split('\r\n')[1];
    expect(line).toMatch(/^2026-12-01,2026-12-31,CAD,0\.00,too-large,too-large,/);
  });

  it('shows no notice when nothing is too large', async () => {
    openSummary('/reports/summary', ONBOARDED);
    await screen.findByText('Nothing to summarise');
    expect(screen.queryByText(/too large/i)).toBeNull();
  });
});
