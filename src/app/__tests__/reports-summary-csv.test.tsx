import { SUMMARY_CSV_HEADERS } from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { block, endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';
import { SUMMARY_SEED } from './helpers/summary-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  startSummaryDay();
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

const CYCLE_SEED = [
  ...SUMMARY_SEED,
  {
    sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('cycleStartDay', '10', 1)",
    params: [],
  },
];

function open(path: string, seed = SUMMARY_SEED) {
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  return { ...openSummary(path, seed), download };
}

async function download(path: string, seed = SUMMARY_SEED) {
  const opened = open(path, seed);
  await block('CAD');
  await opened.user.click(await screen.findByRole('button', { name: 'Download CSV' }));
  await waitFor(() => {
    expect(opened.download).toHaveBeenCalledTimes(1);
  });
  const [name, csv] = opened.download.mock.calls[0] ?? [];
  return { ...opened, name, lines: (csv ?? '').replace('﻿', '').split('\r\n') };
}

describe('Summary CSV', () => {
  it('names the file for the period and Book, with the header and one row per currency', async () => {
    const { name, lines } = await download('/reports/summary');
    expect(name).toBe('Summary_2026-12_all-books.csv');
    expect(lines[0]).toBe(SUMMARY_CSV_HEADERS.join(','));
    expect(lines[1]).toMatch(/^2026-12-01,2026-12-31,CAD,500\.00,15\.00,485\.00,/);
    expect(lines[2]).toMatch(/^2026-12-01,2026-12-31,USD,0\.00,7\.00,-7\.00,/);
  });

  it('puts Lent and Borrowed after Due later out', async () => {
    const { lines } = await download('/reports/summary');
    expect(lines[0]?.endsWith('due_later_out,lent,borrowed')).toBe(true);
    expect(lines[1]?.endsWith(',970.00,0.00')).toBe(true);
  });

  it('is the same file whichever headline is chosen', async () => {
    const { user, download: spy } = open('/reports/summary');
    await block('CAD');
    await user.click(await screen.findByRole('button', { name: 'Download CSV' }));
    await user.click(await screen.findByRole('radio', { name: 'Net total' }));
    await user.click(await screen.findByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(spy).toHaveBeenCalledTimes(2);
    });
    expect(spy.mock.calls[1]?.[1]).toBe(spy.mock.calls[0]?.[1]);
  });

  it('is the same file whichever the Main Currency, which only orders the screen', async () => {
    const cadMain = await download('/reports/summary');
    cadMain.unmount();
    vi.restoreAllMocks();
    const usdMain = await download('/reports/summary', [
      ...SUMMARY_SEED,
      { sql: "UPDATE synced_settings SET value = 'USD' WHERE key = 'mainCurrency'", params: [] },
    ]);
    const shown = screen.getAllByRole('region', { name: /^(CAD|USD)$/u });
    expect(shown.map((region) => region.getAttribute('aria-label'))).toEqual(['USD', 'CAD']);
    expect(usdMain.lines).toEqual(cadMain.lines);
    expect(usdMain.lines.slice(1, 3).map((line) => line.split(',')[2])).toEqual(['CAD', 'USD']);
  });

  it('adds _filtered with a chip, empties Lent and Borrowed, and reloads the same', async () => {
    const { name, lines } = await download('/reports/summary?accounts=default');
    expect(name).toBe('Summary_2026-12_all-books_filtered.csv');
    expect(lines[1]).toMatch(/^2026-12-01,2026-12-31,CAD,500\.00,12\.00,488\.00,/);
    expect(lines[1]?.endsWith(',,')).toBe(true);
  });

  it('narrows by a ?categories= reload to the same filtered file', async () => {
    const { name, lines } = await download('/reports/summary?categories=cat-salary');
    expect(name).toBe('Summary_2026-12_all-books_filtered.csv');
    expect(lines[1]).toMatch(/^2026-12-01,2026-12-31,CAD,500\.00,0\.00,500\.00,/);
  });

  it('writes a Cycle period with its dates and its file-name part', async () => {
    const opened = open('/reports/summary', CYCLE_SEED);
    await block('CAD');
    await opened.user.click(screen.getByRole('tab', { name: 'Cycle' }));
    await screen.findByText('Dec 10, 2026 – Jan 9, 2027');
    await opened.user.click(await screen.findByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(opened.download).toHaveBeenCalledTimes(1);
    });
    expect(opened.download.mock.calls[0]?.[0]).toBe(
      'Summary_2026-12-10_to_2027-01-09_all-books.csv',
    );
    expect(opened.download.mock.calls[0]?.[1]).toContain('2026-12-10,2027-01-09,CAD,');
  });

  it('makes no file for an empty period and says so, leaving the button enabled', async () => {
    const opened = open('/reports/summary?period=2025-01');
    await screen.findByText('Nothing to summarise');
    await opened.user.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByText('Nothing to download for this period.')).toBeInTheDocument();
    expect(opened.download).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeEnabled();
  });
});
