import type { Database } from '@/db';
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import {
  accountStatement,
  bookSeed,
  categorySeed,
  entrySeed,
  testAccount,
  testBook,
  testCategory,
} from '@/db/testing';
import {
  type AccountId,
  type BookId,
  type CategoryId,
  CUSTOM_REPORT_STATE_VERSION,
  type CurrencyCode,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  parseCustomReportStateText,
  type MinorUnits,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { endSummaryDay, startSummaryDay, startWritten } from './helpers/summary-screen';
import { TAX_ON } from './helpers/tax-entry-seed';
import { HALF, huge, notices, TOO_LARGE } from './helpers/too-large-data';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const BREAKDOWN_PATH = '/reports/custom?period=rp-this-month&view=breakdown';
const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', sortOrder: 1 });
const OLD_BOOK = testBook({
  id: 'old' as BookId,
  name: 'Old Studio',
  sortOrder: 2,
  isArchived: true,
});
const FOOD = testCategory({ id: 'food' as CategoryId, name: 'Food' });
const COFFEE = testCategory({ id: 'coffee' as CategoryId, name: 'Coffee', parentId: FOOD.id });
const CLOSED = 'acc-closed' as AccountId;
const DOLLARS = 'acc-usd' as AccountId;
const LONG = 'W'.repeat(120);
const setting = (key: string, value: string) => ({
  sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
  params: [key, value],
});
const COMMA = [
  setting('customNumberFormat', 'true'),
  setting('thousandsSeparator', '.'),
  setting('decimalSeparator', ','),
  setting('symbolFirst', 'false'),
];
const BASE = [
  ...ONBOARDED,
  ...entrySeed([
    dec('Coffee', '2026-12-03'),
    dec('Rent', '2026-12-04', { categoryId: 'cat-housing' }),
  ]),
];

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  vi.restoreAllMocks();
  endSummaryDay();
});

function open(path: string, seed: Parameters<typeof memoryStart>[0] = BASE) {
  const base = memoryStart(seed);
  let database: Database | undefined;
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') database = result.database;
    return result;
  };
  const rendered = renderApp({ path, historyKey: 'k1', start });
  const stored = async () => {
    const rows = await database?.client.query<{ filter: string }>(
      "SELECT filter FROM saved_reports WHERE id = 'r1'",
    );
    return parseCustomReportStateText(rows?.[0]?.filter);
  };
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  return {
    ...rendered,
    download,
    stored,
    user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }),
  };
}

type User = ReturnType<typeof userEvent.setup>;
const control = (name: string) => screen.findByRole('combobox', { name });
async function pick(user: User, name: string, option: string) {
  await user.click(await control(name));
  await user.click(await screen.findByRole('option', { name: option }));
}
const rowOf = async (label: string) => {
  const item = (await screen.findByText(label, { selector: 'p' })).closest('li');
  if (item === null) throw new Error(`no row for ${label}`);
  return item;
};
const rowLabels = () =>
  screen
    .getAllByRole('listitem')
    .map((li) => li.querySelector(':scope > p')?.textContent)
    .filter((text): text is string => typeof text === 'string');
const optionNames = async (user: User, name: string) => {
  await user.click(await control(name));
  const names = (await screen.findAllByRole('option')).map((o) => o.textContent);
  await user.keyboard('{Escape}');
  return names;
};

describe('Breakdown grouping and labels', () => {
  it('groups by Book then Main category, archived Books and Home included', async () => {
    const entries = entrySeed([
      dec('Coffee', '2026-12-03'),
      dec('Shop buy', '2026-12-04', { bookId: SHOP.id }),
      dec('Old buy', '2026-12-05', { bookId: OLD_BOOK.id, categoryId: 'cat-housing' }),
    ]);
    const { user } = open(BREAKDOWN_PATH, [
      ...ONBOARDED,
      ...bookSeed([SHOP, OLD_BOOK]),
      ...entries,
    ]);
    await pick(user, 'Group by', 'Book');
    await pick(user, 'Then by', 'Main category');
    const old = await rowOf('Old Studio');
    expect(within(old).getByText('Housing')).toBeVisible();
    expect(rowLabels()).toEqual(
      expect.arrayContaining(['Home', 'Beta Shop', 'Old Studio', 'Groceries', 'Housing']),
    );
  });

  it('shows only Home when no Business Book exists', async () => {
    const { user } = open(BREAKDOWN_PATH);
    await pick(user, 'Group by', 'Book');
    await rowOf('Home');
    expect(rowLabels()).toEqual(['Home']);
  });

  it('shows one "No subcategory" row per group outside Group by Main category', async () => {
    const seed = [
      ...ONBOARDED,
      ...categorySeed([FOOD, COFFEE]),
      ...entrySeed([
        dec('Latte', '2026-12-03', { categoryId: FOOD.id, subcategoryId: COFFEE.id }),
        dec('Lunch', '2026-12-04', { categoryId: FOOD.id }),
        dec('Rent', '2026-12-05', { categoryId: 'cat-housing' }),
      ]),
    ];
    const { user } = open(BREAKDOWN_PATH, seed);
    await pick(user, 'Group by', 'Subcategory');
    await rowOf('Food › Coffee');
    expect(rowLabels().filter((label) => label === 'No subcategory')).toHaveLength(1);
  });

  it('nests the name alone under Group by Main category, with "No subcategory" beside it', async () => {
    const seed = [
      ...ONBOARDED,
      ...categorySeed([FOOD, COFFEE]),
      ...entrySeed([
        dec('Latte', '2026-12-03', { categoryId: FOOD.id, subcategoryId: COFFEE.id }),
        dec('Lunch', '2026-12-04', { categoryId: FOOD.id }),
      ]),
    ];
    const { user } = open(BREAKDOWN_PATH, seed);
    await pick(user, 'Then by', 'Subcategory');
    const food = await rowOf('Food');
    expect(within(food).getByText('Coffee', { selector: 'p' })).toBeVisible();
    expect(within(food).getByText('No subcategory', { selector: 'p' })).toBeVisible();
  });

  it('names a closed Account by its name', async () => {
    const seed = [
      ...BASE,
      accountStatement(testAccount({ id: CLOSED, name: 'Old Visa', isClosed: true })),
      ...entrySeed([dec('Old buy', '2026-12-06', { accountId: CLOSED })]),
    ];
    const { user } = open(BREAKDOWN_PATH, seed);
    await pick(user, 'Group by', 'Account');
    expect(await rowOf('Old Visa')).toBeVisible();
  });

  it('writes tax rows as stored, through the number marks, and "No tax"', async () => {
    const seed = [
      ...BASE,
      TAX_ON,
      ...COMMA,
      ...entrySeed([
        dec('Plain tax', '2026-12-06', { taxRate: 13000 as never, taxAmount: 130 as MinorUnits }),
        dec('Labelled', '2026-12-07', {
          taxRate: 14975 as never,
          taxAmount: 150 as MinorUnits,
          taxLabel: 'QST',
        }),
      ]),
    ];
    const { user } = open(BREAKDOWN_PATH, seed);
    await pick(user, 'Group by', 'Tax rate');
    await rowOf('Tax 13%');
    await rowOf('QST 14,975%');
    await rowOf('No tax');
  });

  it('gives two currencies two blocks, each under its heading, and one currency none', async () => {
    const seed = [
      ...BASE,
      accountStatement(
        testAccount({ id: DOLLARS, name: 'Dollars', currency: 'USD' as CurrencyCode }),
      ),
      ...entrySeed([dec('Dollar', '2026-12-09', { accountId: DOLLARS, currency: 'USD' })]),
    ];
    const two = open(BREAKDOWN_PATH, seed);
    const blocks = async () =>
      (await screen.findAllByText('Groceries', { selector: 'p' })).map(
        (p) => p.closest('section')?.querySelector(':scope > h3')?.textContent ?? null,
      );
    expect(await blocks()).toEqual(['CAD', 'USD']);
    two.unmount();
    open(BREAKDOWN_PATH);
    expect(await blocks()).toEqual([null]);
  });

  it('shows one too-large notice, and wraps a 120-character Account name at 320 px', async () => {
    mockMediaWidth(320);
    const seed = [
      ...ONBOARDED,
      accountStatement(testAccount({ id: CLOSED, name: LONG })),
      ...entrySeed([
        huge('big-a'),
        huge('big-b'),
        dec('Long', '2026-12-10', { accountId: CLOSED }),
      ]),
    ];
    const { user } = open(BREAKDOWN_PATH, seed);
    await pick(user, 'Group by', 'Account');
    expect((await screen.findAllByText(TOO_LARGE)).length).toBeGreaterThan(0);
    expect(notices()).toHaveLength(1);
    const label = await screen.findByText(LONG, { selector: 'p' });
    expect(label.className).toContain('wrap-anywhere');
    expect(label.className).toContain('min-w-0');
  });

  it('shows the one notice for a too-large row when every total fits', async () => {
    const seed = [
      ...ONBOARDED,
      accountStatement(testAccount({ id: CLOSED, name: 'Other' })),
      // Cash: Income HALF and a Grocery Refund of HALF, so its Net is twice HALF; Expense nets to 0.
      ...entrySeed([
        dec('Pay', '2026-12-10', { categoryId: 'cat-salary', direction: 'inflow', amount: HALF }),
        dec('Back', '2026-12-10', { direction: 'inflow', amount: HALF }),
        dec('Buy', '2026-12-10', { accountId: CLOSED, amount: HALF }),
      ]),
    ];
    const { user } = open(BREAKDOWN_PATH, seed);
    await pick(user, 'Group by', 'Account');
    await rowOf('Other');
    expect(within(await rowOf('Cash')).getByText(TOO_LARGE)).toBeVisible();
    expect(notices()).toHaveLength(1);
  });
});

describe('Breakdown with Tax off', () => {
  const taxRateRow = (groupBy: 'tax-rate' | 'main-category') =>
    createSavedReportStatements(
      {
        id: 'r1' as SavedReportId,
        name: 'Tax report',
        state: {
          version: CUSTOM_REPORT_STATE_VERSION,
          filter: EMPTY_REPORT_FILTER,
          view: { ...DEFAULT_VIEW_SETTINGS, view: 'breakdown', groupBy },
        },
        sortOrder: 0,
        createdAt: utcMillis(1),
        updatedAt: utcMillis(1),
      },
      utcMillis(1),
    );

  it('offers "Tax rate" only while Tax is on', async () => {
    const off = open(BREAKDOWN_PATH);
    expect(await optionNames(off.user, 'Group by')).not.toContain('Tax rate');
    off.unmount();
    const on = open(BREAKDOWN_PATH, [...BASE, TAX_ON]);
    expect(await optionNames(on.user, 'Group by')).toContain('Tax rate');
  });

  it('shows a saved Tax rate grouping as Main category and keeps it on Save Changes', async () => {
    const { user, router, stored } = open('/reports/custom/r1', [
      ...BASE,
      ...taxRateRow('tax-rate'),
    ]);
    expect(await control('Group by')).toHaveTextContent('Main category');
    await startWritten(router);
    await pick(user, 'Then by', 'Account');
    await user.click(await screen.findByRole('button', { name: 'Save Changes' }));
    await waitFor(() => {
      expect(screen.queryByText('Edited')).toBeNull();
    });
    const state = await stored();
    expect(state?.view.groupBy).toBe('tax-rate');
    expect(state?.view.thenBy).toBe('account');
  });
});

describe('Breakdown CSV, empty and error', () => {
  it('downloads one row per group and Then by group with the labels on screen', async () => {
    const { user, download } = open(BREAKDOWN_PATH);
    await pick(user, 'Group by', 'Account');
    await pick(user, 'Then by', 'Main category');
    await rowOf('Cash');
    await user.click(await screen.findByRole('button', { name: 'CSV' }));
    await waitFor(() => {
      expect(download).toHaveBeenCalledTimes(1);
    });
    const [name, csv] = download.mock.calls[0] ?? [];
    expect(name).toContain('breakdown');
    const lines = String(csv).trim().split(/\r?\n/);
    expect(lines[0]).toBe('currency,account,main_category,income,expense,net');
    expect(lines.slice(1)).toEqual([
      expect.stringMatching(/^CAD,Cash,,/),
      expect.stringMatching(/^CAD,Cash,Groceries,/),
      expect.stringMatching(/^CAD,Cash,Housing,/),
    ]);
  });

  it('says nothing matches, and nothing to download, for an empty report', async () => {
    const { user, download } = open(
      '/reports/custom?period=rp-this-month&side=income&view=breakdown',
    );
    expect(await screen.findByText('No entries match.')).toBeVisible();
    await user.click(await screen.findByRole('button', { name: 'CSV' }));
    expect(await screen.findByText('Nothing to download for this period.')).toBeVisible();
    expect(download).not.toHaveBeenCalled();
  });

  it('says the report could not be loaded and reads again on Retry', async () => {
    const controlled = controlledStart(BASE);
    controlled.control.failReads = /e\.tax_label AS tax_label/;
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp({ path: BREAKDOWN_PATH, historyKey: 'k1', start: controlled.start });
    expect(await screen.findByText('The report could not be loaded.')).toBeVisible();
    controlled.control.failReads = null;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await rowOf('Groceries')).toBeVisible();
    expect(screen.queryByText('The report could not be loaded.')).toBeNull();
  });
});
