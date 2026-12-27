// @vitest-environment jsdom
import {
  accountStatement,
  bookSeed,
  entrySeed,
  testAccount,
  testBook,
  type testEntry,
  testTransfer,
} from '@/db/testing';
import {
  type AccountId,
  type BookId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  HOME_BOOK_ID,
  type MinorUnits,
  TAX_REPORT_CSV_HEADERS,
  type TaxRate,
} from '@/domain';
import * as downloadMod from '@/shared/lib/download-csv';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { renderApp } from './helpers/render-app';
import { sale, taxSeed } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

type Over = Parameters<typeof testEntry>[0];

const biz = 'biz' as AccountId;
const usd = 'USD' as CurrencyCode;
const salary = 'cat-salary' as CategoryId;
const groceries = 'cat-groceries' as CategoryId;

/** An outflow of `amount` minor units with `tax` of them in it; Groceries unless said. */
const spent = (id: string, amount: number, tax: number | null, over: Over = {}) =>
  sale(id, {
    direction: 'outflow',
    categoryId: groceries,
    amount: amount as MinorUnits,
    taxRate: tax === null ? null : (13000 as TaxRate),
    taxAmount: tax as MinorUnits | null,
    ...over,
  });

const earned = (id: string, amount: number, over: Over = {}) =>
  sale(id, { amount: amount as MinorUnits, taxRate: null, taxAmount: null, ...over });

const cash = { accountId: DEFAULT_ACCOUNT_ID };
const home = { bookId: HOME_BOOK_ID };
// A second Business Book, so that "Shop" alone is a Book the report offers.
const STUDIO = testBook({ id: 'studio' as BookId, name: 'Studio' });

const ENTRIES = [
  sale('Sale'),
  earned('Tips', 4000, cash),
  spent('Return', 2260, 260, { categoryId: salary }),
  spent('Paint', 6500, 650),
  spent('Stamps', 1000, null, cash),
  spent('Easel', 1100, 100, { bookId: STUDIO.id }),
  // A restore can leave tax on a Loan Payment: it counts, with no tax.
  spent('Repayment', 3000, 300, { kind: 'loan-payment' }),
  spent('Forgiven', 7000, null, { kind: 'loan-forgiveness' }),
  spent('Bread', 5650, 650, home),
  earned('Pay', 20000, { ...home, ...cash }),
  spent('Dollars', 2000, 200, { ...home, accountId: 'usd' as AccountId, currency: usd }),
  ...testTransfer('Move', biz, DEFAULT_ACCOUNT_ID, {
    occurredOn: '2026-08-10' as CivilDate,
    amount: 5000 as MinorUnits,
  }),
];

const SEED = taxSeed(
  ...bookSeed([STUDIO]),
  accountStatement(testAccount({ id: 'usd' as AccountId, name: 'Dollar Account', currency: usd })),
  ...entrySeed(ENTRIES),
);

const PAGE = '/reports/tax?period=2026-Q3&book=all';
const DATES = '2026-07-01,2026-09-30';
/** The session of a page narrowed to Business Chequing. */
const ACCOUNT_FILTER = JSON.stringify({
  tilesYear: null,
  categoriesOn: false,
  panel: 'account=biz',
  minAmount: '',
  maxAmount: '',
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  toast.dismiss();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function open(path = PAGE) {
  const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
  const controlled = controlledStart(SEED);
  const rendered = renderApp({ path, historyKey: 'k1', start: controlled.start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  return { ...rendered, download, control: controlled.control, user };
}

type App = ReturnType<typeof open>;

const report = () => screen.findByRole('region', { name: 'Tax Report' });
const button = async (name: string | RegExp) =>
  within(await report()).findByRole('button', { name });
const csvButton = () => button('Download CSV');
const enabled = async () => {
  await waitFor(async () => {
    expect(await csvButton()).toBeEnabled();
  });
};

async function choose(app: App, item: 'Figures' | 'Entries') {
  await enabled();
  await app.user.click(await csvButton());
  await app.user.click(await screen.findByRole('menuitem', { name: item }));
}

/** The file made by choosing `item`: its name and its lines. */
async function file(app: App, item: 'Figures' | 'Entries') {
  const before = app.download.mock.calls.length;
  await choose(app, item);
  await waitFor(() => {
    expect(app.download).toHaveBeenCalledTimes(before + 1);
  });
  const [name, csv = ''] = app.download.mock.calls[before] ?? [];
  const lines = csv.replace('\uFEFF', '').trimEnd().split('\r\n');
  return { name, lines };
}

/** The columns the tests read, of either file. */
type Column =
  | 'title'
  | 'currency'
  | 'amount'
  | 'kind'
  | 'category_kind'
  | 'taxed_income'
  | 'non_taxed_income'
  | 'total_income'
  | 'expenses_pre_tax'
  | 'total_expenses'
  | 'tax_collected'
  | 'tax_paid'
  | 'tax_amount'
  | 'home_tax_collected'
  | 'home_tax_paid';

/** The rows of a file as records by column name; no seeded text holds a comma. */
function records(lines: readonly string[]): Record<Column, string>[] {
  const [header = '', ...body] = lines;
  const names = header.split(',');
  return body.map((line) => {
    const cells = line.split(',');
    return Object.fromEntries(names.map((name, at) => [name, cells[at] ?? ''])) as Record<
      Column,
      string
    >;
  });
}

const titles = (lines: readonly string[]) =>
  records(lines)
    .map((row) => row.title)
    .sort();

const cents = (cell = '') => Math.round(Number(cell) * 100);

/** The figures of one currency, added up from the "Entries" rows alone. */
function sums(lines: readonly string[], currency: string) {
  const total = {
    taxed_income: 0,
    non_taxed_income: 0,
    total_income: 0,
    expenses_pre_tax: 0,
    total_expenses: 0,
    tax_collected: 0,
    tax_paid: 0,
  };
  for (const row of records(lines).filter((each) => each.currency === currency)) {
    const amount = cents(row.amount);
    // Only a standard Entry's tax is in a return.
    const inTax = row.kind === 'standard' && row.tax_amount !== '';
    const tax = inTax ? Math.sign(amount) * cents(row.tax_amount) : 0;
    if (row.category_kind === 'income') {
      total.total_income += amount;
      total.tax_collected += tax;
      if (inTax) total.taxed_income += amount - tax;
      else total.non_taxed_income += amount;
    } else {
      total.total_expenses -= amount;
      total.expenses_pre_tax -= amount - tax;
      total.tax_paid -= tax;
    }
  }
  return total;
}

/** Keeps the Entry reads pending; the returned function lets them through. */
function holdEntryReads(app: App) {
  let resolveAll: () => void = () => undefined;
  app.control.holdReads = {
    match: /FROM entries/,
    until: new Promise<void>((resolve) => (resolveAll = resolve)),
  };
  return () => {
    app.control.holdReads = null;
    resolveAll();
  };
}

/** Keeps a closing menu on the page, as its closing animation does in a browser. */
function animateMenuClose() {
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((node, pseudo) => {
    const styles = real(node, pseudo);
    if (node.getAttribute('role') === 'menu') {
      Object.defineProperty(styles, 'animationName', {
        get: () => (node.getAttribute('data-state') === 'closed' ? 'exit' : 'none'),
      });
    }
    return styles;
  });
}

describe('the "Download CSV" menu of a Tax Report', () => {
  it('stands between "Category breakdown" and "Filters", and works by keyboard', async () => {
    const app = open();
    await enabled();
    const trigger = await csvButton();
    const after = (a: Node, b: Node) =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const breakdown = within(await report()).getByRole('switch', { name: 'Category breakdown' });
    expect(after(breakdown, trigger)).toBe(true);
    expect(after(trigger, await button('Filters'))).toBe(true);

    trigger.focus();
    await app.user.keyboard('{Enter}');
    const menu = await screen.findByRole('menu', { name: 'Download CSV' });
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(['Figures', 'Entries']);
    await app.user.keyboard('{Enter}');
    await waitFor(() => {
      expect(app.download).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
  });

  it('says it is exporting, keeps the focus and opens nothing, while the Entries are read', async () => {
    const app = open();
    await enabled();
    const release = holdEntryReads(app);
    await choose(app, 'Entries');
    const trigger = await button('Exporting CSV…');
    await waitFor(() => {
      expect(trigger).toHaveFocus();
    });
    expect(trigger).toHaveAttribute('aria-disabled', 'true');
    expect(trigger).toHaveClass('aria-disabled:opacity-50');
    await app.user.click(trigger);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    for (const key of ['{Enter}', ' ', '{ArrowDown}']) {
      await app.user.keyboard(key);
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    }

    release();
    await enabled();
    expect(app.download).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveFocus();
    expect(trigger).not.toHaveAttribute('aria-disabled');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await app.user.keyboard('{Enter}');
    expect(await screen.findByRole('menu', { name: 'Download CSV' })).toBeInTheDocument();
  });

  it.each(['Figures', 'Entries'] as const)(
    'makes one %s file when chosen twice while the menu closes',
    async (item) => {
      animateMenuClose();
      const app = open();
      await enabled();
      const release = holdEntryReads(app);
      await choose(app, item);
      const closing = screen.getByRole('menuitem', { name: item, hidden: true });
      await app.user.click(closing);
      const ended = Object.assign(new Event('animationend'), { animationName: 'exit' });
      fireEvent(screen.getByRole('menu', { hidden: true }), ended);
      release();
      await enabled();
      await waitFor(() => {
        expect(app.download).toHaveBeenCalled();
      });
      expect(app.download).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps the file and opens nothing when the period changes during an export', async () => {
    const app = open();
    await enabled();
    const release = holdEntryReads(app);
    await choose(app, 'Entries');
    const trigger = await button('Exporting CSV…');
    await app.user.click(await within(await report()).findByRole('button', { name: 'Aug 2026' }));
    await waitFor(() => {
      expect(trigger).toBeDisabled();
    });
    await app.user.click(trigger);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    release();
    await enabled();
    expect(await csvButton()).toBe(trigger);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(app.download).toHaveBeenCalledTimes(1);
    expect(app.download.mock.calls[0]?.[0]).toBe('Tax-Report-Entries_2026-Q3_all-books.csv');
  });

  it.each([
    ['at first', null],
    ['after a change of period', 'Aug 2026'],
    ['after a change of Book', 'Home'],
    ['after a change of filter', 'Clear extra filters'],
  ])('is disabled until the reads are ready, %s', async (_, change) => {
    if (change === 'Clear extra filters') {
      window.sessionStorage.setItem('reports-tax:k1', ACCOUNT_FILTER);
    }
    const app = open();
    if (change !== null) await enabled();
    const release = holdEntryReads(app);
    if (change !== null) {
      const role = change === 'Home' ? 'radio' : 'button';
      await app.user.click(await within(await report()).findByRole(role, { name: change }));
    }
    await waitFor(async () => {
      expect(await csvButton()).toBeDisabled();
    });
    release();
    await enabled();
  });
});

describe('the "Figures" file', () => {
  it('holds one row per currency of what is on screen, Home tax beside it', async () => {
    const { name, lines } = await file(open(), 'Figures');
    expect(name).toBe('Tax-Report_2026-Q3_all-books.csv');
    expect(lines).toEqual([
      TAX_REPORT_CSV_HEADERS.join(','),
      `${DATES},CAD,80.00,40.00,130.40,108.50,116.00,10.40,7.50,2.90,0.00,6.50`,
      `${DATES},USD,0.00,0.00,0.00,0.00,0.00,0.00,0.00,0.00,0.00,2.00`,
    ]);
  });

  it('holds Home with no filed tax when Home is chosen', async () => {
    const { name, lines } = await file(open('/reports/tax?period=2026-Q3&book=home'), 'Figures');
    expect(name).toBe('Tax-Report_2026-Q3_home.csv');
    expect(lines.slice(1)).toEqual([
      `${DATES},CAD,0.00,200.00,200.00,50.00,56.50,,,,0.00,6.50`,
      `${DATES},USD,0.00,0.00,0.00,18.00,20.00,,,,0.00,2.00`,
    ]);
  });

  it('follows the corrected Book of an address whose Book is gone', async () => {
    const { name, lines } = await file(open('/reports/tax?period=2026-Q3&book=gone'), 'Figures');
    expect(name).toBe('Tax-Report_2026-Q3_all-books.csv');
    expect(lines[1]).toContain(',10.40,7.50,2.90,');
  });

  it('writes too-large for a figure past the limit', async () => {
    const huge = 9_000_000_000_000_000 as MinorUnits;
    const download = vi.spyOn(downloadMod, 'downloadCsvFile').mockImplementation(() => undefined);
    renderApp({
      path: PAGE,
      seed: taxSeed(
        ...entrySeed([
          sale('One', { amount: huge, taxAmount: huge }),
          sale('Two', { amount: huge, taxAmount: huge }),
        ]),
      ),
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await enabled();
    await user.click(await csvButton());
    await user.click(await screen.findByRole('menuitem', { name: 'Figures' }));
    expect(download.mock.calls[0]?.[1]).toContain('too-large');
  });
});

describe('the "Entries" file', () => {
  it('holds every Entry that counts under All, taxed or not, and none of Home', async () => {
    const { name, lines } = await file(open(), 'Entries');
    expect(name).toBe('Tax-Report-Entries_2026-Q3_all-books.csv');
    expect(titles(lines)).toEqual([
      'Easel',
      'Paint',
      'Repayment',
      'Return',
      'Sale',
      'Stamps',
      'Tips',
    ]);
    expect(records(lines).map((row) => row.currency)).not.toContain('USD');
    const repayment = records(lines).find((row) => row.title === 'Repayment');
    expect(repayment?.tax_amount).toBe('3.00');
  });

  it('holds Home when Home is chosen', async () => {
    const { name, lines } = await file(open('/reports/tax?period=2026-Q3&book=home'), 'Entries');
    expect(name).toBe('Tax-Report-Entries_2026-Q3_home.csv');
    expect(titles(lines)).toEqual(['Bread', 'Dollars', 'Pay']);
  });

  it.each([
    ['Business', 'all', null, 'CAD'],
    ['Home', 'home', null, 'CAD'],
    ['one Book with an Account filter', 'shop', ACCOUNT_FILTER, 'CAD'],
  ])('adds up to the figures for %s', async (_, book, session, currency) => {
    if (session !== null) window.sessionStorage.setItem('reports-tax:k1', session);
    const app = open(`/reports/tax?period=2026-Q3&book=${book}`);
    const figures = records((await file(app, 'Figures')).lines).find(
      (row) => row.currency === currency,
    );
    const rows = (await file(app, 'Entries')).lines;
    // Home's tax is in its own two columns.
    const atHome = book === 'home';
    const total = sums(rows, currency);
    expect(total).toEqual({
      taxed_income: cents(figures?.taxed_income),
      non_taxed_income: cents(figures?.non_taxed_income),
      total_income: cents(figures?.total_income),
      expenses_pre_tax: cents(figures?.expenses_pre_tax),
      total_expenses: cents(figures?.total_expenses),
      tax_collected: cents(atHome ? figures?.home_tax_collected : figures?.tax_collected),
      tax_paid: cents(atHome ? figures?.home_tax_paid : figures?.tax_paid),
    });
    expect(total.total_expenses).toBeGreaterThan(0);
  });
});

describe('the files of a narrowed or empty Tax Report', () => {
  it('end "_filtered" while extra filters are on, and hold only what they leave', async () => {
    window.sessionStorage.setItem('reports-tax:k1', ACCOUNT_FILTER);
    const app = open('/reports/tax?period=2026-Q3&book=shop');
    const figures = await file(app, 'Figures');
    const entries = await file(app, 'Entries');
    expect(figures.name).toBe('Tax-Report_2026-Q3_shop_filtered.csv');
    expect(figures.lines[1]).toBe(`${DATES},CAD,80.00,0.00,90.40,88.50,95.00,10.40,6.50,3.90,,`);
    expect(entries.name).toBe('Tax-Report-Entries_2026-Q3_shop_filtered.csv');
    expect(titles(entries.lines)).toEqual(['Paint', 'Repayment', 'Return', 'Sale']);
  });

  it.each(['Figures', 'Entries'] as const)(
    'makes no %s file for an empty period, and says so',
    async (item) => {
      const app = open('/reports/tax?period=2024-Q1&book=all');
      await choose(app, item);
      expect(await screen.findByText('Nothing to download for this period.')).toBeInTheDocument();
      expect(app.download).not.toHaveBeenCalled();
    },
  );
});
