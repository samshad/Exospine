import * as downloadMod from '@/shared/lib/download-csv';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { CATEGORY_SEED, TWO_CURRENCIES } from './helpers/category-seed';
import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.sessionStorage.clear();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

function open(seed = CATEGORY_SEED) {
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  renderApp({ path: '/reports/category', from: '/overview', historyKey: 'k1', seed });
  return { download, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

describe('Category CSV', () => {
  it('holds the Benchmarks rows in order with the screen average and change', async () => {
    const { user, download } = open();
    await screen.findByText('Spent in December');
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(download).toHaveBeenCalledTimes(1);
    });
    const [name, csv] = download.mock.calls[0] ?? [];
    expect(name).toMatch(/^Category-Report.*2026-12/);
    expect(name).not.toContain('_CAD');
    const lines = (csv ?? '')
      .replace('\ufeff', '')
      .split('\r\n')
      .filter((line) => line !== '');
    expect(lines[0]).toBe(
      'month,kind,currency,category,amount,average,look_back_months,change_percent',
    );
    expect(lines[1]).toMatch(/^2026-12,expense,CAD,Groceries,354\.00,300\.00,12,18/);
    expect(lines.slice(1).map((line) => line.split(',')[3])).toEqual([
      'Groceries',
      'Transport',
      'Dining Out',
      'Other Expense',
      'Utilities',
    ]);
  });

  it('ends the file name with the currency when the currency picker shows', async () => {
    const { user, download } = open(TWO_CURRENCIES);
    await screen.findByRole('radiogroup', { name: 'Currency' });
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(download).toHaveBeenCalledTimes(1);
    });
    const [name, csv] = download.mock.calls[0] ?? [];
    expect(name).toMatch(/_CAD/);
    expect(csv).not.toContain('USD');
  });

  it('does nothing, and says nothing, while the report is still loading', async () => {
    const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    const controlled = controlledStart(CATEGORY_SEED);
    controlled.control.holdReads = { match: /FROM entries/, until };
    renderApp({ path: '/reports/category', from: '/overview', start: controlled.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Download CSV' }));
    expect(download).not.toHaveBeenCalled();
    expect(screen.queryByText('Nothing to download for this period.')).toBeNull();
    await act(async () => {
      release();
      await until;
    });
    await screen.findByText('Spent in December');
  });

  it('toasts instead of downloading when the window has no rows', async () => {
    const { user, download } = open(ONBOARDED);
    await screen.findByRole('heading', { name: 'Category Report' });
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByText('Nothing to download for this period.')).toBeInTheDocument();
    expect(download).not.toHaveBeenCalled();
  });
});
