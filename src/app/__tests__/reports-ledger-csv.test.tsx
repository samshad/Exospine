import { accountStatement, bookSeed, entrySeed, testAccount, testBook } from '@/db/testing';
import {
  type AccountId,
  type BookId,
  DEFAULT_ACCOUNT_ID,
  encodeEntriesCsv,
  type MinorUnits,
  type TaxRate,
} from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { dec, LEDGER_SEED } from './helpers/ledger-seed';
import { renderApp } from './helpers/render-app';
import { TAX_ON } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', kind: 'business', sortOrder: 1 });
const ODD = 'acc-odd' as AccountId;
const SEED = [
  ...LEDGER_SEED,
  ...bookSeed([SHOP]),
  accountStatement(testAccount({ id: ODD, name: 'Joint: Home/Bills*?' })),
  ...entrySeed([
    dec('Paint', '2026-12-04', { bookId: SHOP.id }),
    dec('Rent', '2026-12-06', { accountId: ODD }),
  ]),
];
const HEADER = encodeEntriesCsv([]);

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

function open(path: string, more: typeof SEED = []) {
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  const rendered = renderApp({ path, historyKey: 'k1', seed: [...SEED, ...more] });
  return {
    ...rendered,
    download,
    user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
  };
}

const dataLines = (csv: string) => csv.split('\r\n').filter((line) => line !== '').length - 1;

async function download(path: string) {
  const opened = open(path);
  await opened.user.click(await screen.findByRole('button', { name: 'Download CSV' }));
  await waitFor(() => {
    expect(opened.download).toHaveBeenCalledTimes(1);
  });
  const [name, csv] = opened.download.mock.calls[0] ?? [];
  return { ...opened, name, csv: csv ?? '' };
}

describe('Monthly Ledger CSV', () => {
  it('names the file for all Books and gives the v1 header with exactly the shown rows', async () => {
    const { name, csv } = await download('/reports?month=2026-12');
    expect(name).toBe('Monthly-Ledger_2026-12_all-books.csv');
    expect(csv.startsWith(HEADER.trimEnd())).toBe(true);
    const heading = await screen.findByRole('heading', { name: /Monthly Spending List/ });
    // The heading counts Entries, a Transfer as two, and so does the file.
    expect(heading.textContent).toContain(`(${String(dataLines(csv))} entries)`);
    expect(csv).toContain('Coffee');
    expect(csv).not.toContain('Old');
    expect(csv).not.toContain('Waiting');
  });

  it('names the file business when the ledger shows every Book but Home', async () => {
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'all-except', bookId: 'home' as BookId } });
    });
    const { name, csv } = await download('/reports?month=2026-12');
    expect(name).toBe('Monthly-Ledger_2026-12_business.csv');
    expect(csv).toContain('Paint');
    expect(csv).not.toContain('Coffee');
  });

  it('holds exactly the rows left by the Filters', async () => {
    const opened = open('/reports?month=2026-12');
    await screen.findByRole('heading', { name: /Monthly Spending List/ });
    await opened.user.click(screen.getByRole('button', { name: 'Filters' }));
    await opened.user.click(await screen.findByRole('checkbox', { name: 'Dollars' }));
    await opened.user.click(screen.getByRole('button', { name: 'Apply' }));
    const heading = await screen.findByRole('heading', {
      name: 'December 2026 Monthly Spending List (1 entry)',
    });
    await opened.user.click(screen.getByRole('button', { name: 'Download CSV' }));
    await waitFor(() => {
      expect(opened.download).toHaveBeenCalledTimes(1);
    });
    const csv = opened.download.mock.calls[0]?.[1] ?? '';
    expect(heading).toBeInTheDocument();
    expect(dataLines(csv)).toBe(1);
    expect(csv).toContain('Dollar');
    expect(csv).not.toContain('Coffee');
  });

  it('has the same bytes in Full Total and in Pre-tax', async () => {
    const hotel = dec('Hotel', '2026-12-02', {
      amount: 11300 as MinorUnits,
      taxRate: 13000 as TaxRate,
      taxAmount: 1300 as MinorUnits,
    });
    const opened = open('/reports?month=2026-12', [TAX_ON, ...entrySeed([hotel])]);
    const file = async (tail: RegExp) => {
      await screen.findByRole('heading', { name: tail });
      opened.download.mockClear();
      await opened.user.click(screen.getByRole('button', { name: 'Download CSV' }));
      await waitFor(() => {
        expect(opened.download).toHaveBeenCalledTimes(1);
      });
      return opened.download.mock.calls[0];
    };
    const full = await file(/with tax\)$/);
    await opened.user.click(screen.getByRole('radio', { name: 'Pre-tax' }));
    expect(await file(/before tax\)$/)).toEqual(full);
    expect(full?.[1]).toContain('Hotel');
  });

  it('names a one-Account file by the Account, not a Book, and holds only its rows', async () => {
    const { name, csv } = await download(`/reports/ledger/${DEFAULT_ACCOUNT_ID}?month=2026-12`);
    expect(name).toBe('Monthly-Ledger_2026-12_cash.csv');
    expect(csv).toContain('Coffee');
    expect(csv).toContain('Paint');
    expect(csv).not.toContain('Rent');
  });

  it('cleans an odd Account name for the file name', async () => {
    const { name } = await download(`/reports/ledger/${ODD}?month=2026-12`);
    expect(name).toBe('Monthly-Ledger_2026-12_joint-home-bills.csv');
  });

  it('makes no file for an empty month and says so, leaving the button enabled', async () => {
    const opened = open('/reports?month=2025-01');
    await screen.findByText('No entries in January 2025');
    await opened.user.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByText('Nothing to download for this period.')).toBeInTheDocument();
    expect(opened.download).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeEnabled();
  });
});
