import type * as db from '@/db';
import * as downloadMod from '@/shared/lib/download-csv';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
const failing = vi.hoisted(() => ({ lastMonth: false }));
vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof db>();
  return {
    ...actual,
    // The totals read of last month (side B of Compare on a This month filter) fails while set.
    useReportTotals: vi.fn((...args: Parameters<typeof actual.useReportTotals>) => {
      const read = actual.useReportTotals(...args);
      return failing.lastMonth && args[0].from === '2026-11-01'
        ? { ...read, isError: true, isSuccess: false }
        : read;
    }),
  };
});

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  failing.lastMonth = false;
  vi.restoreAllMocks();
  endSummaryDay();
});

describe('Compare CSV', () => {
  it('makes no file while one side failed to read, and does not say the period is empty', async () => {
    failing.lastMonth = true;
    const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
    const { user } = openSummary('/reports/custom?period=rp-this-month&view=compare');
    await screen.findByRole('button', { name: 'Retry' });
    const csv = screen.getByRole('button', { name: /CSV/ });
    await user.click(csv);
    expect(download).not.toHaveBeenCalled();
    expect(screen.queryByText('Nothing to download for this period.')).toBeNull();
  });
});
