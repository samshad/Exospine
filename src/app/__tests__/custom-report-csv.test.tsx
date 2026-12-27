import { accountStatement, bookSeed, entrySeed, testAccount, testBook } from '@/db/testing';
import {
  type AccountId,
  type BookId,
  type CurrencyCode,
  encodeEntriesCsv,
  type MinorUnits,
} from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMediaWidth } from '@/test/mock-media-width';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { controlledStart } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', kind: 'business', sortOrder: 1 });
const DOLLARS = 'acc-usd' as AccountId;
const SEED = [
  ...ONBOARDED,
  ...bookSeed([SHOP]),
  accountStatement(testAccount({ id: DOLLARS, name: 'Dollars', currency: 'USD' as CurrencyCode })),
  ...entrySeed([
    dec('Coffee', '2026-12-03'),
    dec('Paint', '2026-12-04', { bookId: SHOP.id }),
    dec('Dollar', '2026-12-09', { accountId: DOLLARS, currency: 'USD' }),
    dec('Old', '2026-10-01'),
  ]),
];
const HEADER = encodeEntriesCsv([]).trimEnd();
const TAX_ON = {
  sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('taxEnabled', 'true', 1)",
};
const TAXED = entrySeed([
  dec('Taxed', '2026-12-06', { taxRate: 13000 as never, taxAmount: 130 as MinorUnits }),
]);

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

function open(path: string, seed = SEED) {
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  return { download, ...openSummary(path, seed) };
}

async function saved(path: string, seed = SEED) {
  const opened = open(path, seed);
  await opened.user.click(await screen.findByRole('button', { name: 'CSV' }));
  await waitFor(() => {
    expect(opened.download).toHaveBeenCalledTimes(1);
  });
  const [name, csv] = opened.download.mock.calls[0] ?? [];
  return { name: name ?? '', csv: csv ?? '', unmount: opened.unmount };
}

describe('Custom Report CSV', () => {
  it('names the file for the report and gives the Entries columns', async () => {
    const { name, csv } = await saved('/reports/custom?period=rp-this-month&view=list');
    expect(name).toBe('Custom-Report_2026-12_all-books_list.csv');
    expect(csv.startsWith(HEADER)).toBe(true);
  });

  it('is the same file whichever the Main Currency, which only orders the screen', async () => {
    const path = '/reports/custom?period=rp-this-month&view=breakdown';
    // The tiles and the Breakdown blocks each head a currency: each code once, in reading order.
    const shown = () => [
      ...new Set(
        screen.getAllByRole('heading', { name: /^(CAD|USD)$/u }).map((h) => h.textContent),
      ),
    ];
    const cadMain = await saved(path);
    expect(shown()).toEqual(['CAD', 'USD']);
    cadMain.unmount();
    vi.restoreAllMocks();
    const usdMain = await saved(path, [
      ...SEED,
      { sql: "UPDATE synced_settings SET value = 'USD' WHERE key = 'mainCurrency'" },
    ]);
    expect(shown()).toEqual(['USD', 'CAD']);
    expect(usdMain.csv).toBe(cadMain.csv);
  });

  it('gives exactly the rows the List shows for a filtered report', async () => {
    const { csv } = await saved('/reports/custom?period=rp-this-month&side=expense&view=list');
    expect(csv).toContain('Coffee');
    expect(csv).toContain('Paint');
    expect(csv).not.toContain('Old');
    expect(await screen.findByText('Coffee')).toBeInTheDocument();
    expect(screen.queryByText('Old')).toBeNull();
  });

  it('gives only the Business Books rows for a Business-only report', async () => {
    const { name, csv } = await saved(
      '/reports/custom?period=rp-this-month&books=business&view=list',
    );
    expect(name).toBe('Custom-Report_2026-12_business_list.csv');
    expect(csv).toContain('Paint');
    expect(csv).not.toContain('Coffee');
    expect(screen.queryByText('Coffee')).toBeNull();
  });

  it('gives the rows of every currency in one file', async () => {
    const { csv } = await saved('/reports/custom?period=rp-this-month&view=list');
    expect(csv).toContain('Dollar');
    expect(csv).toContain('USD');
    expect(csv).toContain('CAD');
  });

  it('reads the report Books, archived ones included, not the top bar Book', async () => {
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'home' as BookId } });
    });
    const old = testBook({ id: 'old' as BookId, name: 'Old Venture', sortOrder: 3 });
    const seed = [
      ...SEED,
      ...bookSeed([{ ...old, isArchived: true }]),
      ...entrySeed([dec('OldSale', '2026-12-11', { bookId: old.id })]),
    ];
    const { csv } = await saved(
      '/reports/custom?period=rp-this-month&books=business&view=list',
      seed,
    );
    expect(csv).toContain('Paint');
    expect(csv).toContain('OldSale');
    expect(csv).not.toContain('Coffee');
  });

  it('narrows by a remembered Tax choice only while Tax is on', async () => {
    const path = '/reports/custom?period=rp-this-month&tax=with&view=list';
    const off = await saved(path, [...SEED, ...TAXED]);
    expect(off.csv).toContain('Taxed');
    expect(off.csv).toContain('Coffee');
    off.unmount();
    vi.restoreAllMocks();
    const on = await saved(path, [...SEED, ...TAXED, TAX_ON]);
    expect(on.csv).toContain('Taxed');
    expect(on.csv).not.toContain('Coffee');
  });

  it('shows the busy text while the file is built', async () => {
    vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
    const controlled = controlledStart(SEED);
    const path = '/reports/custom?period=rp-this-month&view=list';
    renderApp({ path, historyKey: 'k1', start: controlled.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByText('Coffee');
    let release = (): void => undefined;
    controlled.control.holdReads = {
      match: /occurred_on ASC/,
      until: new Promise((resolve) => {
        release = () => {
          resolve(undefined);
        };
      }),
    };
    await user.click(screen.getByRole('button', { name: 'CSV' }));
    expect(await screen.findByRole('button', { name: 'Exporting CSV…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    release();
    expect(await screen.findByRole('button', { name: 'CSV' })).toBeEnabled();
  });

  it('says there is nothing to download and saves no file', async () => {
    const opened = open('/reports/custom?period=rp-last-month&view=list');
    await screen.findByText('No entries match.');
    await opened.user.click(screen.getByRole('button', { name: 'CSV' }));
    expect(await screen.findByText('Nothing to download for this period.')).toBeInTheDocument();
    expect(opened.download).not.toHaveBeenCalled();
  });

  it('fits 320 px: the header buttons wrap and nothing is wider than the page', async () => {
    window.innerWidth = 320;
    mockMediaWidth(320);
    const { container, user } = open('/reports/custom?period=rp-this-month&view=list');
    // R1 reversed: below 640 px "CSV" lives in "More", not in the header row.
    const filters = await screen.findByRole('button', { name: 'Filters' });
    expect(filters.parentElement).toHaveClass('flex-wrap');
    await user.click(screen.getByRole('button', { name: 'More' }));
    expect(await screen.findByRole('menuitem', { name: 'CSV' })).toBeInTheDocument();
    const wide = [...container.querySelectorAll<HTMLElement>('*')].filter(
      (el) => Number.parseFloat(el.style.width) > 320,
    );
    expect(wide).toEqual([]);
  });
});
