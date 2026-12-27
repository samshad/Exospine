import { accountStatement, bookSeed, entrySeed, testAccount, testBook } from '@/db/testing';
import type { AccountId, BookId, CategoryId, CurrencyCode, MinorUnits } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart, type StartControl } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { huge, notices, TOO_LARGE } from './helpers/too-large-data';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', sortOrder: 1 });
const DOLLARS = 'acc-usd' as AccountId;
const setting = (key: string, value: string) => ({
  sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
  params: [key, value],
});
const TAX_ON = setting('taxEnabled', 'true');
const COMMA = [
  setting('customNumberFormat', 'true'),
  setting('thousandsSeparator', '.'),
  setting('decimalSeparator', ','),
  setting('symbolFirst', 'false'),
];
const ENTRIES = entrySeed([
  dec('Coffee', '2026-12-03'),
  dec('Pay', '2026-12-05', {
    direction: 'inflow',
    categoryId: 'cat-salary' as CategoryId,
    amount: 50000 as MinorUnits,
  }),
  dec('Taxed', '2026-12-06', { taxRate: 13000 as never, taxAmount: 130 as MinorUnits }),
  dec('Refunded', '2026-12-07', { direction: 'inflow', amount: 400 as MinorUnits }),
]);
const SEED = [...ONBOARDED, ...ENTRIES];
const open = (path = '/reports/custom', seed: Parameters<typeof openSummary>[1] = SEED) =>
  openSummary(path, seed);
const viewBarPeriod = () =>
  screen
    .getAllByRole('button', { name: /^Period: / })
    .find((b) => b.closest('aside, [role="dialog"]') === null);
const chip = (label: string) =>
  screen.findByRole('button', { name: `Filter: ${label}. Open filters` });
const chipLabels = () =>
  screen.getAllByRole('button', { name: /^Filter: .*\. Open filters$/ }).map((b) => b.textContent);

beforeEach(() => {
  startSummaryDay();
});
afterEach(() => {
  endSummaryDay();
});

describe('Custom Report chips, tiles and List', () => {
  it('lays out the view switch, help line, period selector, chips, tiles and List in that order', async () => {
    open();
    const first = await chip('This month');
    const income = await screen.findByText('Income', { selector: 'p' });
    const coffee = await screen.findByText('Coffee');
    const bar = viewBarPeriod();
    if (!bar) throw new Error('no view bar selector');
    const switchGroup = screen.getByRole('radiogroup', { name: 'View' });
    const help = screen.getByText('Every matching entry, newest day first.');
    const before = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(switchGroup, help)).toBe(true);
    expect(before(help, bar)).toBe(true);
    expect(before(bar, first)).toBe(true);
    expect(before(first, income)).toBe(true);
    expect(before(income, coffee)).toBe(true);
  });

  it('shows one chip per criterion in panel order, "Not: ..." and "No subcategory" included', async () => {
    open(
      '/reports/custom?period=rp-this-month&books=home,shop&accounts=default&side=expense&categories=cat-groceries,cat-housing&not=1&nosub=1&tax=with&currencies=CAD&view=list',
      [...SEED, TAX_ON, ...bookSeed([SHOP])],
    );
    await chip('This month');
    await waitFor(() => {
      expect(chipLabels()).toEqual([
        'This month',
        'Home +1',
        'Cash',
        'Expense',
        'Not: Groceries +1',
        'No subcategory',
        'With tax',
        'CAD',
      ]);
    });
    expect(screen.getAllByRole('button', { name: 'Clear all' })).toHaveLength(2);
  });

  it('has no x on the period chip and opens the Timeline group on a tap', async () => {
    const { user } = open();
    const period = await chip('This month');
    expect(screen.queryByRole('button', { name: 'Remove filter: This month' })).toBeNull();
    await waitFor(() => {
      expect(period).toBeEnabled();
    });
    await user.click(period);
    const panel = await screen.findByRole('complementary', { name: 'Report Filters' });
    await waitFor(() => {
      expect(within(panel).getByRole('heading', { name: 'Timeline' })).toHaveFocus();
    });
  });

  it('opens the group of a chip on a tap and removes the criterion with its x', async () => {
    const { user, router } = open('/reports/custom?period=rp-this-month&side=expense&view=list');
    await user.click(await chip('Expense'));
    const panel = await screen.findByRole('complementary', { name: 'Report Filters' });
    await waitFor(() => {
      expect(within(panel).getByRole('heading', { name: 'What' })).toHaveFocus();
    });
    await user.click(screen.getByRole('button', { name: 'Remove filter: Expense' }));
    await waitFor(() => {
      expect(decodeURIComponent(router.state.location.search)).not.toContain('side=');
    });
    expect(screen.queryByRole('button', { name: 'Remove filter: Expense' })).toBeNull();
  });

  it('writes an amount bound in the number marks the person uses', async () => {
    const { user } = open('/reports/custom?period=rp-this-month&view=list', [...SEED, ...COMMA]);
    await user.type(await screen.findByLabelText('Minimum'), '50,00');
    expect(await chip('Over 50,00')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Maximum'), '200,00');
    expect(await chip('50,00 to 200,00')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Minimum'));
    expect(await chip('Under 200,00')).toBeInTheDocument();
  });

  it('leaves the Tax chip out while Tax is off', async () => {
    open('/reports/custom?period=rp-this-month&tax=with&view=list');
    await chip('This month');
    expect(chipLabels()).toEqual(['This month']);
  });

  it('shows Income, Expense and Net, and the tax tiles only while Tax is on', async () => {
    const { unmount } = open();
    await screen.findByText('Net', { selector: 'p' });
    expect(screen.getByText('Income', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Expense', { selector: 'p' })).toBeInTheDocument();
    expect(screen.queryByText('Net tax')).toBeNull();
    expect(screen.queryByText('Tax collected')).toBeNull();
    unmount();
    open('/reports/custom', [...SEED, TAX_ON]);
    expect(await screen.findByText('Tax collected')).toBeInTheDocument();
    expect(screen.getByText('Tax paid')).toBeInTheDocument();
    expect(screen.getByText('Net tax')).toBeInTheDocument();
    expect(screen.getByText('Net tax', { selector: 'p' }).nextElementSibling).toHaveClass(
      'font-semibold',
    );
    expect(screen.getByText('Net', { selector: 'p' }).nextElementSibling).toHaveClass(
      'font-semibold',
    );
    expect(screen.getByText('Income', { selector: 'p' }).nextElementSibling).not.toHaveClass(
      'font-semibold',
    );
  });

  it('heads each currency only when there are several', async () => {
    const { unmount } = open();
    await screen.findByText('Net', { selector: 'p' });
    expect(screen.queryByRole('heading', { name: 'CAD' })).toBeNull();
    unmount();
    open('/reports/custom', [
      ...SEED,
      accountStatement(
        testAccount({ id: DOLLARS, name: 'Dollars', currency: 'USD' as CurrencyCode }),
      ),
      ...entrySeed([dec('Dollar', '2026-12-09', { accountId: DOLLARS, currency: 'USD' })]),
    ]);
    expect(await screen.findByRole('heading', { name: 'CAD' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'USD' })).toBeInTheDocument();
  });

  it('lists the Entries newest day first and tags a Refund', async () => {
    open();
    await screen.findByText('Coffee');
    const titles = screen
      .getAllByText(/^(Coffee|Pay|Taxed|Refunded)$/)
      .map((node) => node.textContent);
    expect(titles).toEqual(['Refunded', 'Taxed', 'Pay', 'Coffee']);
    expect(screen.getByText('Purchase refund')).toBeInTheDocument();
  });

  it('opens the Entry editor over the report on a tap', async () => {
    const { user, router } = open();
    await user.click(await screen.findByText('Coffee'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/entries/Coffee');
  });

  it('says "No entries match." when nothing is in the period', async () => {
    open('/reports/custom?period=rp-last-month&view=list');
    expect(await screen.findByText('No entries match.')).toBeInTheDocument();
  });

  it('says why a chosen currency matches nothing', async () => {
    open('/reports/custom?period=rp-this-month&accounts=default&currencies=USD&view=list');
    expect(await screen.findByText('No entries match.')).toBeInTheDocument();
    expect(screen.getByText('None of the chosen accounts use USD.')).toBeInTheDocument();
  });

  it('never shows a tax name in the page', async () => {
    open('/reports/custom', [...SEED, TAX_ON]);
    await screen.findByText('Net tax');
    // Per element: the page's whole textContent glues words together ("0.00HST") past `\b`.
    expect(screen.queryAllByText(/\b(HST|GST|VAT)\b/)).toHaveLength(0);
  });

  it('wraps a very long Book name in its chip instead of cutting it', async () => {
    const name = 'Long '.repeat(20).trim();
    const long = testBook({ id: 'long' as BookId, name, sortOrder: 2 });
    open('/reports/custom?period=rp-this-month&books=long&view=list', [
      ...SEED,
      ...bookSeed([long]),
    ]);
    const button = await chip(name);
    expect(button).toHaveClass('min-w-0', '[overflow-wrap:anywhere]', 'whitespace-normal');
    expect(button.closest('li')).toHaveClass('max-w-full');
  });

  it('names the one Business Book in its chip, as the panel does (story 32)', async () => {
    open('/reports/custom?period=rp-this-month&books=business&view=list', [
      ...SEED,
      ...bookSeed([SHOP]),
    ]);
    expect(await chip('Beta Shop')).toBeInTheDocument();
    expect(chipLabels()).not.toContain('Business');
  });

  it('shows "Too large to show" with one notice when the totals overflow', async () => {
    open('/reports/custom', [...ONBOARDED, ...entrySeed([huge('big-a'), huge('big-b')])]);
    expect((await screen.findAllByText(TOO_LARGE)).length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(notices()).toHaveLength(1);
    });
  });
});

/** The report's own reads: only they carry the narrowing's Side check. */
const REPORT_READS = /c\.kind IS NOT NULL/;
const openControlled = (control: (c: StartControl) => void) => {
  const controlled = controlledStart(SEED);
  control(controlled.control);
  renderApp({ path: '/reports/custom', historyKey: 'k1', start: controlled.start });
  return { controlled, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
};

describe('Custom Report while loading and failing', () => {
  it('shows a blank space, no figures, while the results load (story 59)', async () => {
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    openControlled((c) => {
      c.holdReads = { match: REPORT_READS, until };
    });
    await chip('This month');
    expect(screen.queryByText('Income', { selector: 'p' })).toBeNull();
    expect(screen.queryByText('No entries match.')).toBeNull();
    expect(screen.queryByText('Coffee')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => {
      release();
      await until;
    });
    expect(await screen.findByText('Coffee')).toBeInTheDocument();
  });

  it('says the report could not be loaded and reads again on Retry (story 58)', async () => {
    const { controlled, user } = openControlled((c) => {
      c.failReads = REPORT_READS;
    });
    expect(await screen.findByText('The report could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByText('Income', { selector: 'p' })).toBeNull();
    controlled.control.failReads = null;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Coffee')).toBeInTheDocument();
    expect(screen.queryByText('The report could not be loaded.')).toBeNull();
  });
});
