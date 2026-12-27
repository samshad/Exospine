import { DEFAULT_ACCOUNT_ID } from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { YEAR_SEED } from './helpers/account-year-seed';
import { controlledStart } from './helpers/controlled-start';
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
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  delete (window as { matchMedia?: unknown }).matchMedia;
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

function open(path: string) {
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  const rendered = renderApp({ path, historyKey: 'k1', seed: YEAR_SEED });
  return {
    ...rendered,
    download,
    user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
  };
}

describe('Account Year CSV', () => {
  it('names the file by Account and year and holds exactly the table rows', async () => {
    const { user, download } = open(
      `/reports/account-year?account=${DEFAULT_ACCOUNT_ID}&year=2026`,
    );
    const rows = within(await screen.findByRole('table')).getAllByRole('row');
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(download).toHaveBeenCalledTimes(1);
    });
    const [name, csv] = download.mock.calls[0] ?? [];
    expect(name).toBe('Account-Year-Ledger-cash_2026.csv');
    const lines = (csv ?? '').split('\r\n').filter((line) => line !== '');
    // One header line, then one line per table row (the table has its own header row).
    expect(lines).toHaveLength(rows.length);
    expect(lines[3]).toBe('2026-03,CAD,700.00,-300.00');
  });

  it('does nothing while the year is still loading', async () => {
    const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    const controlled = controlledStart(YEAR_SEED);
    controlled.control.holdReads = { match: /FROM entries/, until };
    renderApp({
      path: `/reports/account-year?account=${DEFAULT_ACCOUNT_ID}&year=2026`,
      historyKey: 'k1',
      start: controlled.start,
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Download CSV' }));
    expect(download).not.toHaveBeenCalled();
    expect(screen.queryByText('Nothing to download for this period.')).toBeNull();
    await act(async () => {
      release();
      await until;
    });
    await screen.findByRole('table');
  });

  it('toasts instead of downloading for a year with no months', async () => {
    const { user, download } = open('/reports/account-year?year=2031');
    await screen.findByText('No months elapsed in 2031');
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByText('Nothing to download for this period.')).toBeInTheDocument();
    expect(download).not.toHaveBeenCalled();
  });
});
