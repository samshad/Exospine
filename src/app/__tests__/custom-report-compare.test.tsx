import { bookSeed, entrySeed, testBook } from '@/db/testing';
import { type BookId, type CurrencyCode } from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { mockMediaWidth } from '@/test/mock-media-width';
import { moneyMatch, moneyText } from '@/test/money-text';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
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
const LONG = 'W'.repeat(120);
const BASE = [
  ...ONBOARDED,
  ...entrySeed([
    dec('Coffee', '2026-12-03'),
    dec('Old', '2026-11-04', { amount: 500 as never }),
    dec('Dollars', '2026-12-05', { currency: 'USD' as CurrencyCode }),
  ]),
];
const WITH_SHOP = [
  ...BASE,
  ...bookSeed([SHOP]),
  ...entrySeed([dec('Shop buy', '2026-12-06', { bookId: SHOP.id, amount: 3000 as never })]),
];
const PATH = '/reports/custom?period=rp-this-month&view=compare';

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

function open(path: string, seed: Parameters<typeof controlledStart>[0] = BASE) {
  const started = controlledStart(seed);
  const rendered = renderApp({ path, historyKey: 'k1', start: started.start });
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

/** The A, B and Difference values of one line in a currency's block. */
async function lineFigures(currency: string, line: string) {
  const block = await screen.findByRole('region', { name: currency });
  const figures = (await within(block).findByText(line, { selector: 'p' })).nextElementSibling;
  return [...(figures?.querySelectorAll('dd') ?? [])].map((dd) => dd.textContent);
}

describe('Compare view', () => {
  it('compares This month with Last month, signs the Difference A − B and Swap flips it (D38)', async () => {
    const { user } = open(PATH);
    await waitFor(async () => {
      expect(await lineFigures('CAD', 'Expense')).toEqual([
        '$12.00 CAD',
        '$5.00 CAD',
        moneyText('+$7.00 CAD'),
      ]);
    });
    expect(screen.getByText('Two periods, or two Books, side by side.')).toBeTruthy();
    expect(
      screen.getByText('The period filter is ignored; the two selected periods are compared.'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Swap books' })).toBeNull();
    const a = screen.getByRole('group', { name: 'A' });
    expect(within(a).getByRole('button', { name: 'Period: This month' })).toBeTruthy();
    const b = screen.getByRole('group', { name: 'B' });
    expect(within(b).getByRole('button', { name: 'Period: Last month' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Swap periods' }));
    await waitFor(async () => {
      const [first, second, difference] = await lineFigures('CAD', 'Expense');
      expect([first, second]).toEqual(['$5.00 CAD', '$12.00 CAD']);
      expect(difference).toBe(moneyText('−$7.00 CAD'));
    });
  });

  it('hides the tiles and keeps currencies apart (D40)', async () => {
    open(PATH);
    expect(await screen.findByRole('region', { name: 'CAD' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'USD' })).toBeTruthy();
    // Every "Income" on screen is a Compare line title inside a currency block: no tile.
    for (const income of screen.getAllByText('Income', { selector: 'p' })) {
      expect(income.closest('section[aria-label]')).not.toBeNull();
    }
  });

  it('hides the kind switch without a Business Book, shows it with one', async () => {
    open(PATH);
    await screen.findByRole('region', { name: 'CAD' });
    expect(screen.queryByRole('radiogroup', { name: 'Compare kind' })).toBeNull();
    cleanup();
    open(PATH, WITH_SHOP);
    expect(await screen.findByRole('radiogroup', { name: 'Compare kind' })).toBeTruthy();
  });

  it('stacks the sides below 640 px and puts them side by side from 640 px, Swap full width (D47)', async () => {
    open(PATH);
    const a = await screen.findByRole('group', { name: 'A' });
    const sides = a.parentElement;
    expect(sides?.className).toContain('grid-cols-1');
    expect(sides?.className).toContain('min-[640px]:grid-cols-2');
    expect(sides?.contains(screen.getByRole('group', { name: 'B' }))).toBe(true);
    const swap = screen.getByRole('button', { name: 'Swap periods' });
    expect(sides?.nextElementSibling).toBe(swap);
    expect(swap.className).toContain('w-full');
  });

  it('names a Book vs Book CSV for both Books', async () => {
    const { user, download } = open(PATH, WITH_SHOP);
    await user.click(await screen.findByRole('radio', { name: 'Book vs Book' }));
    await screen.findByRole('button', { name: 'Swap books' });
    // Each side reads only its own Book over the filter period: Business 30.00, Home 12.00.
    await waitFor(async () => {
      expect(await lineFigures('CAD', 'Expense')).toEqual([
        '$30.00 CAD',
        '$12.00 CAD',
        moneyText('+$18.00 CAD'),
      ]);
    });
    await user.click(screen.getByRole('button', { name: 'CSV' }));
    await waitFor(() => {
      expect(download).toHaveBeenCalled();
    });
    const [name, text] = download.mock.calls[0] ?? [];
    expect(String(name)).toBe('Custom-Report_2026-12_business-vs-home_compare.csv');
    expect(String(text).split(/\r?\n/)[0]).toBe('﻿currency,line,a_business,b_home,difference');
  });

  it('swaps periods, then compares Books once a Business Book exists', async () => {
    const { user } = open(PATH, WITH_SHOP);
    await screen.findByRole('region', { name: 'CAD' });
    await user.click(screen.getByRole('button', { name: 'Swap periods' }));
    await user.click(await screen.findByRole('radio', { name: 'Book vs Book' }));
    expect(await screen.findByRole('button', { name: 'Swap books' })).toBeTruthy();
    expect(
      screen.getByText('The book filter is ignored; the two selected books are compared.'),
    ).toBeTruthy();
    await pick(user, 'A', 'Home');
    expect(await screen.findByText('Both sides show the same books.')).toBeTruthy();
  });

  it('shows the reason lines when both sides are empty', async () => {
    open(PATH, [...ONBOARDED]);
    expect(await screen.findByText('No entries match.')).toBeTruthy();
  });

  it('downloads a CSV named for both periods', async () => {
    const { user, download } = open(PATH);
    await screen.findByRole('region', { name: 'CAD' });
    await user.click(screen.getByRole('button', { name: /download csv|export csv|csv/i }));
    await waitFor(() => {
      expect(download).toHaveBeenCalled();
    });
    const [name, text] = download.mock.calls[0] ?? [];
    expect(String(name)).toContain('2026-12-vs-2026-11');
    expect(String(text).split('\n')[0]).toMatch(/^\ufeffcurrency,line,a_.+,b_.+,difference/);
  });

  it('shows an error with Retry', async () => {
    const { control } = open(PATH);
    await screen.findByRole('region', { name: 'CAD' });
    control.failReads = /FROM entries/;
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole('button', { name: 'Swap periods' }));
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeTruthy();
    control.failReads = null;
    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole('button', { name: 'Retry' }));
    expect(await within(document.body).findByRole('region', { name: 'CAD' })).toBeTruthy();
  });

  it('wraps a long Book name', async () => {
    const long = testBook({ id: 'long' as BookId, name: LONG, sortOrder: 2 });
    const { user } = open(PATH, [...WITH_SHOP, ...bookSeed([long])]);
    await screen.findByRole('region', { name: 'CAD' });
    await user.click(await screen.findByRole('radio', { name: 'Book vs Book' }));
    await pick(user, 'A', LONG);
    const trigger = await screen.findByRole('combobox', { name: 'A' });
    expect(trigger.querySelector('.min-w-0.wrap-anywhere')?.textContent).toBe(LONG);
    expect(trigger.textContent).toContain(LONG);
    const wrapper = trigger.closest('div.min-w-0');
    expect(wrapper?.className).toContain('[&_button]:whitespace-normal!');
    expect(wrapper?.className).toContain('[&_[data-slot=select-value]]:line-clamp-none!');
    expect(wrapper?.className).toContain('[&_[data-slot=select-value]]:wrap-anywhere');
  });

  it('starts All time as This month against Last month', async () => {
    open('/reports/custom?period=rp-all-time&view=compare');
    const a = await screen.findByRole('group', { name: 'A' });
    expect(within(a).getByRole('button', { name: 'Period: This month' })).toBeTruthy();
    const b = screen.getByRole('group', { name: 'B' });
    expect(within(b).getByRole('button', { name: 'Period: Last month' })).toBeTruthy();
  });

  it('compares Q1 2026 with Q1 2025 picked on both sides', async () => {
    const seed = [
      ...BASE,
      ...entrySeed([
        dec('Q1 now', '2026-02-10', { amount: 900 as never }),
        dec('Q1 then', '2025-02-10', { amount: 400 as never }),
      ]),
    ];
    const { user } = open(PATH, seed);
    await screen.findByRole('region', { name: 'CAD' });
    for (const [side, from, to] of [
      ['A', '2026-01-01', '2026-03-31'],
      ['B', '2025-01-01', '2025-03-31'],
    ] as const) {
      const group = screen.getByRole('group', { name: side });
      await user.click(within(group).getByRole('button', { name: /^Period: / }));
      await user.click(await screen.findByRole('menuitemradio', { name: 'Custom' }));
      const dialog = await screen.findByRole('dialog', { name: 'Date range' });
      await user.clear(within(dialog).getByLabelText('From'));
      await user.type(within(dialog).getByLabelText('From'), from);
      await user.clear(within(dialog).getByLabelText('To'));
      await user.type(within(dialog).getByLabelText('To'), to);
      await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
    }
    const cad = await screen.findByRole('region', { name: 'CAD' });
    const expense = (await within(cad).findByText('Expense', { selector: 'p' })).nextElementSibling;
    await waitFor(() => {
      const figures = [...(expense?.querySelectorAll('dd') ?? [])].map((dd) => dd.textContent);
      expect(figures).toEqual(['$9.00 CAD', '$4.00 CAD', moneyText('+$5.00 CAD')]);
    });
    expect(expense?.textContent).toContain('A: Jan 1, 2026 – Mar 31, 2026');
  });

  it('shows a currency on one side only as zero on the other', async () => {
    open(PATH);
    const usd = await screen.findByRole('region', { name: 'USD' });
    expect(within(usd).getAllByText('$0.00 USD').length).toBeGreaterThan(0);
    expect(
      within(usd).getAllByText(new RegExp(`^${moneyMatch('+$').source}.*USD$`, 'u')).length,
    ).toBeGreaterThan(0);
  });

  it('writes one CSV row per currency and line, with tax lines only while Tax is on', async () => {
    const taxed = dec('Taxed', '2026-12-06', { taxRate: 13000 as never, taxAmount: 130 as never });
    const off = open(PATH, [...BASE, ...entrySeed([taxed])]);
    await screen.findByRole('region', { name: 'CAD' });
    await off.user.click(screen.getByRole('button', { name: 'CSV' }));
    await waitFor(() => {
      expect(off.download).toHaveBeenCalled();
    });
    const plain = String(off.download.mock.calls[0]?.[1]);
    expect(plain).toMatch(/\nCAD,expense,[\d.]+,[\d.]+,[\d.−-]+/);
    expect(plain).toContain('\nUSD,net,');
    expect(plain).not.toContain('tax_paid');
    off.unmount();
    vi.restoreAllMocks();
    const on = open(PATH, [...BASE, ...entrySeed([taxed]), TAX_ON]);
    await screen.findByRole('region', { name: 'CAD' });
    await on.user.click(screen.getByRole('button', { name: 'CSV' }));
    await waitFor(() => {
      expect(on.download).toHaveBeenCalled();
    });
    const withTax = String(on.download.mock.calls[0]?.[1]);
    for (const line of ['tax_collected', 'tax_paid', 'net_tax']) {
      expect(withTax).toContain(`CAD,${line},`);
    }
  });

  it.each([
    ['off', [], ['Income', 'Expense', 'Net']],
    ['on', [TAX_ON], ['Income', 'Expense', 'Net', 'Tax collected', 'Tax paid', 'Net tax']],
  ])('titles the lines of each currency with Tax %s', async (_, tax, titles) => {
    open(PATH, [...BASE, ...tax]);
    for (const currency of ['CAD', 'USD']) {
      const block = await screen.findByRole('region', { name: currency });
      await waitFor(() => {
        expect(
          [...block.querySelectorAll('p')]
            .filter((p) => p.nextElementSibling?.querySelector('dd'))
            .map((p) => p.textContent),
        ).toEqual(titles);
      });
    }
  });
});
