// @vitest-environment jsdom
import { entrySeed } from '@/db/testing';
import { listFilteredPage } from '@/db/repositories/filtered-entries';
import type * as FilteredEntries from '@/db/repositories/filtered-entries';
import { getTaxEnabled } from '@/db/repositories/settings-repository';
import type * as SettingsRepository from '@/db/repositories/settings-repository';
import { DEFAULT_ACCOUNT_ID, type MinorUnits, parseCsvText, type TaxRate } from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { moneyText } from '@/test/money-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dec, LEDGER_SEED } from './helpers/ledger-seed';
import { renderApp } from './helpers/render-app';
import { TAX_ON } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
vi.mock('@/db/repositories/settings-repository', async (importOriginal) => {
  const actual = await importOriginal<typeof SettingsRepository>();
  return { ...actual, getTaxEnabled: vi.fn(actual.getTaxEnabled) };
});
vi.mock('@/db/repositories/filtered-entries', async (importOriginal) => {
  const actual = await importOriginal<typeof FilteredEntries>();
  return { ...actual, listFilteredPage: vi.fn(actual.listFilteredPage) };
});

const read = vi.mocked(getTaxEnabled);
const realRead = read.getMockImplementation();
const listRead = vi.mocked(listFilteredPage);

const taxed = (title: string, date: string, rate: number, tax: number) =>
  dec(title, date, { taxRate: rate as TaxRate, taxAmount: tax as MinorUnits });
const SEED = [
  ...LEDGER_SEED,
  ...entrySeed([taxed('Hotel', '2026-12-04', 13000, 115), taxed('Stamps', '2026-12-02', 0, 0)]),
];
const MONTH = '/reports/monthly-ledger?month=2026-12';
const CASH = `/reports/ledger/${DEFAULT_ACCOUNT_ID}?month=2026-12`;
const STORED = JSON.stringify({ scope: null, panel: 'taxed=1', minAmount: '', maxAmount: '' });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
  listRead.mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  if (realRead !== undefined) read.mockImplementation(realRead);
});

function open({ path = MONTH, taxOn = true, stored = false } = {}) {
  if (stored) window.sessionStorage.setItem('reports-ledger:k1', STORED);
  const rendered = renderApp({ path, historyKey: 'k1', seed: taxOn ? [...SEED, TAX_ON] : SEED });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}
type Opened = ReturnType<typeof open>;

const TAX_SHOWN = ', with tax';
const NO_TAX = '';

/** The heading's count says how much of the month is listed; its tail, whether Tax is on. */
const listed = (count: number, tail: typeof TAX_SHOWN | typeof NO_TAX) =>
  screen.findByRole('heading', {
    name: `December 2026 Monthly Spending List (${String(count)} entries${tail})`,
  });
const press = async (user: Opened['user'], name: string | RegExp) => {
  await user.click(await screen.findByRole('button', { name }));
};
const panel = () => screen.findByRole('dialog', { name: 'Filters' });
const session = () => window.sessionStorage.getItem('reports-ledger:k1') ?? '';

async function switchOn(user: Opened['user']) {
  await press(user, 'Filters');
  await user.click(await screen.findByRole('switch', { name: 'Taxed only' }));
  await press(user, 'Apply');
}

describe('Monthly Ledger "Taxed only" with Tax on', () => {
  it('narrows the list and the CSV, counts in "Filters (n)" and is there after Back and a reload', async () => {
    const first = open();
    await listed(9, TAX_SHOWN);
    const summary = () => screen.getByRole('group', { name: 'Summary' });
    await waitFor(() => {
      expect(summary()).toHaveTextContent(moneyText('Expense −$464.00 CAD'));
    });
    await switchOn(first.user);
    await listed(2, TAX_SHOWN);
    await waitFor(() => {
      expect(summary()).toHaveTextContent('Expense $24.00 CAD');
    });
    expect(screen.getByRole('button', { name: 'Filters (1)' })).toBeInTheDocument();
    const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
    await press(first.user, 'Download CSV');
    await waitFor(() => {
      expect(download).toHaveBeenCalled();
    });
    const lines = (download.mock.calls[0]?.[1] ?? '').split('\r\n').filter((line) => line !== '');
    expect(lines).toHaveLength(3);
    const csv = parseCsvText(download.mock.calls[0]?.[1] ?? '');
    if (!csv.ok) throw new Error('the CSV did not parse');
    const title = csv.value.headers.indexOf('title');
    expect(csv.value.rows.map((row) => row.cells[title])).toEqual(['Stamps', 'Hotel']);
    await act(async () => {
      await first.router.navigate('/entries');
    });
    await act(async () => {
      await first.router.navigate(-1);
    });
    await listed(2, TAX_SHOWN);
    first.unmount();
    open();
    await listed(2, TAX_SHOWN);
  });

  it('narrows one Account’s ledger too', async () => {
    const { user } = open({ path: CASH });
    await screen.findByRole('button', { name: /Coffee/ });
    await switchOn(user);
    await listed(2, TAX_SHOWN);
    expect(screen.queryByRole('button', { name: /Coffee/ })).toBeNull();
  });

  it("is cleared by the panel's Reset then Apply", async () => {
    const { user } = open({ stored: true });
    await listed(2, TAX_SHOWN);
    await press(user, 'Filters (1)');
    await user.click(within(await panel()).getByRole('button', { name: 'Reset' }));
    await press(user, 'Apply');
    await listed(9, TAX_SHOWN);
    expect(session()).not.toContain('taxed');
  });

  it('is not offered by the Tax Report', async () => {
    const { user } = open({ path: '/reports/tax' });
    await press(user, /^Filters/);
    await panel();
    expect(screen.queryByRole('switch', { name: 'Taxed only' })).toBeNull();
  });
});

describe('Monthly Ledger "Taxed only" while Tax is off', () => {
  it('is not offered in the panel', async () => {
    const { user } = open({ taxOn: false, stored: true });
    await listed(9, NO_TAX);
    await press(user, 'Filters');
    await within(await panel()).findByRole('checkbox', { name: 'Cash' });
    expect(screen.queryByRole('switch', { name: 'Taxed only' })).toBeNull();
  });

  it.each([
    [
      'another filter',
      async ({ user }: Opened) => {
        await press(user, 'Filters');
        await user.click(within(await panel()).getByRole('checkbox', { name: 'Cash' }));
        await press(user, 'Apply');
      },
    ],
    [
      'Apply',
      async ({ user }: Opened) => {
        await press(user, 'Filters');
        await press(user, 'Apply');
      },
    ],
    [
      "the panel's Reset then Apply",
      async ({ user }: Opened) => {
        await press(user, 'Filters');
        await user.click(within(await panel()).getByRole('button', { name: 'Reset' }));
        await press(user, 'Apply');
      },
    ],
  ])('keeps the choice through %s, and shows it when Tax is on again', async (_case, act_) => {
    const app = open({ taxOn: false, stored: true });
    await listed(9, NO_TAX);
    await act_(app);
    expect(session()).toContain('taxed=1');
    await act(async () => {
      await app.router.navigate('/settings');
    });
    const toggle = await screen.findByRole('switch', { name: 'Tax' });
    await waitFor(() => {
      expect(toggle).toBeEnabled();
    });
    await app.user.click(toggle);
    await waitFor(() => {
      expect(toggle).toBeChecked();
    });
    await act(async () => {
      await app.router.navigate(-1);
    });
    await listed(2, TAX_SHOWN);
  });
});

describe('Monthly Ledger reads the Tax setting first', () => {
  const nothingShown = () => {
    expect(screen.queryByRole('heading', { name: /Monthly Spending List/ })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Summary' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeDisabled();
  };
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 100)));

  it('reads no list while it loads, and a panel pressed early keeps the choice', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    read.mockImplementation(async (...args) => {
      await gate;
      if (realRead === undefined) throw new Error('no read');
      return realRead(...args);
    });
    const { user } = open({ stored: true });
    await press(user, /^Filters/);
    await settle();
    nothingShown();
    expect(listRead).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    release();
    await user.click(await within(await panel()).findByRole('checkbox', { name: 'Cash' }));
    await press(user, 'Apply');
    await listed(2, TAX_SHOWN);
    expect(session()).toContain('taxed=1');
    expect(listRead.mock.calls.every(([, filter]) => filter.taxedOnly)).toBe(true);
  });

  it('shows the load error when it cannot be read, and Retry brings the narrowed list', async () => {
    read.mockRejectedValue(new Error('disk read failed'));
    const { user } = open({ stored: true });
    const retry = await screen.findByRole('button', { name: 'Retry' });
    await settle();
    nothingShown();
    expect(listRead).not.toHaveBeenCalled();
    if (realRead !== undefined) read.mockImplementation(realRead);
    await user.click(retry);
    await listed(2, TAX_SHOWN);
  });
});
