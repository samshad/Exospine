import { bookSeed, entrySeed, testBook } from '@/db/testing';
import { type BookId, type CurrencyCode } from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay } from './helpers/summary-screen';
import { TAX_ON } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', sortOrder: 1 });
const SHOP2 = testBook({ id: 'other' as BookId, name: 'Other Shop', sortOrder: 2 });
const MONDAY = {
  sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('firstDayOfWeek', '1', 1)",
  params: [],
};
const BASE = [
  ...ONBOARDED,
  ...entrySeed([
    dec('Coffee', '2026-12-14'),
    dec('Pay', '2026-12-15', { direction: 'inflow', amount: 50000 as never }),
    dec('Dollars', '2026-12-15', { currency: 'USD' as CurrencyCode }),
  ]),
];
const path = (period: string, extra = '') => `/reports/custom?period=${period}&view=trend${extra}`;

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

function open(to: string, seed: Parameters<typeof controlledStart>[0] = BASE) {
  const started = controlledStart(seed);
  const rendered = renderApp({ path: to, historyKey: 'k1', start: started.start });
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  return {
    ...rendered,
    ...started,
    download,
    user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
  };
}

type User = ReturnType<typeof userEvent.setup>;
async function pick(user: User, name: string, option: string) {
  await user.click(await screen.findByRole('combobox', { name }));
  await user.click(await screen.findByRole('option', { name: option }));
}
const chart = (name: string) => screen.findByRole('group', { name });
/** The bucket rows of a chart's screen-reader table: one per bar position, drawn or empty. */
const bars = async (name: string) =>
  within(await screen.findByRole('table', { name }))
    .getAllByRole('row')
    .slice(1);
const cellsOf = (row: HTMLElement) => [...row.querySelectorAll('th, td')].map((c) => c.textContent);
const showByLabels = async (user: User) => {
  await user.click(await screen.findByRole('combobox', { name: 'Show by' }));
  const labels = (await screen.findAllByRole('option')).map((o) => o.textContent);
  await user.keyboard('{Escape}');
  return labels;
};

describe('Trend view', () => {
  it('draws This week as 7 bars per series with the Income and Expense readout', async () => {
    open(path('rp-this-week'));
    expect(await bars('Income & expenses (CAD)')).toHaveLength(7);
    expect(screen.getByText('How the totals move over time.')).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Income & expenses' })).toBeChecked();
    expect(screen.getByRole('combobox', { name: 'Show by' })).toHaveTextContent('Auto');
  });

  it('keeps the tiles above the chart and the controls in rule 11 order', async () => {
    open(path('rp-this-week'));
    await chart('Income & expenses (CAD)');
    const mode = screen.getByRole('radiogroup', { name: 'Trend mode' });
    const tile = screen.getAllByText('Income', { selector: 'p' })[0];
    expect(tile).toBeDefined();
    const before = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(screen.getByRole('radiogroup', { name: 'View' }), mode)).toBe(true);
    expect(before(mode, await chart('Income & expenses (CAD)'))).toBe(true);
  });

  it('hides Day from Show by on All time over a year', async () => {
    const seed = [...BASE, ...entrySeed([dec('Ancient', '2024-01-05')])];
    const { user } = open(path('rp-all-time'), seed);
    await chart('Income & expenses (CAD)');
    const labels = await showByLabels(user);
    expect(labels[0]).toBe('Auto');
    expect(labels).not.toContain('Day');
    expect(labels).toContain('Month');
  });

  it('offers Day on a short range and redraws by it', async () => {
    const { user } = open(path('rp-this-month'));
    await chart('Income & expenses (CAD)');
    expect(await showByLabels(user)).toContain('Day');
    await pick(user, 'Show by', 'Day');
    await waitFor(async () => {
      expect(await bars('Income & expenses (CAD)')).toHaveLength(31);
    });
  });

  it('starts weeks on the first day of the week setting (Monday)', async () => {
    const { user } = open(path('rp-this-month'), [...BASE, MONDAY]);
    await chart('Income & expenses (CAD)');
    await pick(user, 'Show by', 'Week');
    await waitFor(async () => {
      expect(await bars('Income & expenses (CAD)')).toHaveLength(5);
    });
    const firsts = (await bars('Income & expenses (CAD)')).map((r) => cellsOf(r)[0]);
    expect(firsts[1]).toMatch(/^Dec 7, 2026/);
    expect(firsts[2]).toMatch(/^Dec 14, 2026/);
  });

  it('draws one Net bar series in Net only', async () => {
    const { user } = open(path('rp-this-week'));
    await chart('Income & expenses (CAD)');
    await user.click(screen.getByRole('radio', { name: 'Net only' }));
    await chart('Net only (CAD)');
    expect(await bars('Net only (CAD)')).toHaveLength(7);
    expect(screen.queryByRole('group', { name: 'Income & expenses (CAD)' })).toBeNull();
  });

  it('hides the Tax mode while Tax is off and shows Net tax with Tax on', async () => {
    const off = open(path('rp-this-week'));
    await chart('Income & expenses (CAD)');
    expect(screen.queryByRole('radio', { name: 'Tax' })).toBeNull();
    off.unmount();
    const { user } = open(path('rp-this-week'), [...BASE, TAX_ON]);
    await user.click(await screen.findByRole('radio', { name: 'Tax' }));
    await chart('Tax (CAD)');
    const table = await screen.findByRole('table', { name: 'Tax (CAD)' });
    expect(within(table).getByRole('columnheader', { name: 'Net tax' })).toBeVisible();
  });

  it('draws one chart per currency and never mixes them', async () => {
    open(path('rp-this-week'));
    const cad = await chart('Income & expenses (CAD)');
    const usd = await chart('Income & expenses (USD)');
    expect(cad.textContent).not.toContain('USD');
    expect(usd.textContent).not.toContain('CAD');
    expect(await bars('Income & expenses (USD)')).toHaveLength(7);
    expect(screen.getAllByRole('heading', { name: 'CAD' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('heading', { name: 'USD' }).length).toBeGreaterThan(0);
  });

  it('adds up to the tiles at every Show by, All time mid-month to a Posted date after today (D43)', async () => {
    const seed = [
      ...ONBOARDED,
      ...entrySeed([
        dec('Ancient', '2024-01-05'),
        dec('Mid', '2025-06-20'),
        dec('Coffee', '2026-12-14'),
        dec('Pay', '2026-12-15', { direction: 'inflow', amount: 50000 as never }),
        dec('Ahead', '2027-02-10'),
      ]),
    ];
    const { user } = open(path('rp-all-time'), seed);
    await chart('Income & expenses (CAD)');
    const tile = (title: string) =>
      screen.getByText(title, { selector: 'p' }).nextElementSibling?.textContent ?? '';
    // Amounts read "−$488.00 CAD" (a Refund lowers Expense): the sign is U+2212.
    const cents = (text: string) =>
      Math.round(Number(text.replace('−', '-').replace(/[^0-9.-]/g, '')) * 100);
    const sumOf = async (column: number) =>
      (await bars('Income & expenses (CAD)'))
        .map((row) => cents(cellsOf(row)[column] ?? ''))
        .reduce((a, b) => a + b, 0);
    const sizes = await showByLabels(user);
    expect(sizes).toEqual(['Auto', 'Week', 'Month', 'Quarter', 'Year']);
    for (const size of sizes) {
      await pick(user, 'Show by', size);
      await waitFor(async () => {
        expect(await sumOf(1)).toBe(cents(tile('Income')));
        expect(await sumOf(2)).toBe(cents(tile('Expense')));
      });
    }
    expect(cents(tile('Expense'))).toBe(-45200);
  });

  it('adds up several Business Books in one filter', async () => {
    const seed = [
      ...BASE,
      ...bookSeed([SHOP, SHOP2]),
      ...entrySeed([
        dec('Shop buy', '2026-12-15', { bookId: SHOP.id, amount: 3000 as never }),
        dec('Other buy', '2026-12-15', { bookId: SHOP2.id, amount: 2000 as never }),
      ]),
    ];
    open(path('rp-this-week', '&books=shop,other'), seed);
    const rows = await bars('Income & expenses (CAD)');
    const filled = rows.map(cellsOf).filter((cells) => cells[2] !== '$0.00 CAD');
    expect(filled).toEqual([
      [expect.stringContaining('December 15, 2026'), '$0.00 CAD', '$50.00 CAD'],
    ]);
  });
});
