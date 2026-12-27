// @vitest-environment jsdom
import type { Statement } from '@/db';
import { bookSeed, entrySeed, testBook, type testEntry } from '@/db/testing';
import {
  type BookId,
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  HOME_BOOK_ID,
  type MinorUnits,
} from '@/domain';
import { moneyText } from '@/test/money-text';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearMediaWidth, mockMediaWidth } from '@/test/mock-media-width';
import { renderApp } from './helpers/render-app';
import { purchase, sale, taxSeed } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

type Over = Parameters<typeof testEntry>[0];

const atHome: Over = { bookId: HOME_BOOK_ID, accountId: DEFAULT_ACCOUNT_ID };
const untaxed: Over = { taxRate: null, taxAmount: null };
/** Two of these are past the largest total the app can show. */
const HUGE = 9_000_000_000_000_000 as MinorUnits;
const PAGE = '/reports/tax?period=2026-Q3&book=all';
const HOME_PAGE = '/reports/tax?period=2026-Q3&book=home';
const NOTICE = 'Show largest amounts';
const NOTE =
  'Only business Books count toward a filed period. Home tax is shown for reference only.';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
  mockMediaWidth(1024);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  clearMediaWidth();
});

function open(entries: ReturnType<typeof testEntry>[], path = PAGE, ...more: Statement[]) {
  return renderApp({ path, seed: taxSeed(...more, ...entrySeed(entries)) });
}

const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

const report = () => screen.findByRole('region', { name: 'Tax Report' });
const section = async () => within(await report()).findByRole('region', { name: 'CAD' });
const view = async () => within(await section());

/** The row of a list of figures whose own label is `label`. */
async function figureRow(label: string): Promise<HTMLElement> {
  const paragraph = (await view()).getByText(label, { selector: 'p' });
  const item = paragraph.closest('li');
  if (item === null) throw new Error(`no row ${label}`);
  return item;
}

/** The term and value pairs of a row, without its nested rows. */
const pairs = (item: HTMLElement) =>
  [...item.querySelectorAll(':scope > dl > div')].map((div) => div.textContent);

const childRows = (item: HTMLElement) =>
  [...item.querySelectorAll(':scope > div li')].map((li) => [
    li.querySelector('p')?.textContent,
    ...pairs(li as HTMLElement),
  ]);

const categorySwitch = async () =>
  within(await report()).getByRole('switch', { name: 'Category breakdown' });

const toggle = async () => {
  await user().click(await categorySwitch());
};

const notices = async () => within(await report()).queryAllByRole('link', { name: NOTICE });

const tableRows = async (name: string) =>
  within((await view()).getByRole('table', { name }))
    .getAllByRole('row')
    .map((tr) => [...tr.querySelectorAll('th, td')].map((cell) => cell.textContent));

/** A Home sale and purchase beside Shop's, plus a sale with no tax. */
const MIXED = () => [
  sale('Sale'),
  sale('Plain', { ...untaxed, amount: 500 as MinorUnits }),
  purchase('Buy'),
  sale('Home sale', atHome),
  purchase('Home buy', atHome),
];

describe('Tax Report charts', () => {
  it('draws income and net tax, each with its figures as text', async () => {
    open(MIXED());

    expect(await tableRows('Income')).toEqual([
      ['', 'Income'],
      ['Taxed income (pre-tax)', '$100.00 CAD'],
      ['Non-taxed income', '$5.00 CAD'],
    ]);
    expect(await tableRows('Net tax')).toEqual([
      ['', 'Net tax'],
      ['Tax collected', '$13.00 CAD'],
      ['Tax paid', '$6.50 CAD'],
    ]);
    expect((await view()).getByText('Total income: $118.00 CAD')).toBeVisible();
    expect((await view()).getByText('To pay $6.50 CAD')).toBeVisible();
    expect((await view()).getByRole('group', { name: 'Income' })).toBeInTheDocument();
    expect((await view()).getByRole('group', { name: 'Net tax' })).toBeInTheDocument();
  });

  it('says there is no income to split', async () => {
    open([purchase('Buy')]);

    expect((await view()).getByText('No income to split in this period.')).toBeVisible();
    expect((await view()).queryByRole('table', { name: 'Income' })).toBeNull();
    expect((await view()).getByText('To get back $6.50 CAD')).toBeVisible();
  });

  it('draws no ring when refunds make a part negative', async () => {
    const refund = sale('Refund', {
      ...untaxed,
      direction: 'outflow',
      amount: 500 as MinorUnits,
    });
    open([sale('Sale'), refund]);

    expect(await tableRows('Income')).toContainEqual(['Non-taxed income', moneyText('−$5.00 CAD')]);
    expect((await view()).queryByRole('group', { name: 'Income' })).toBeNull();
    expect((await view()).getByRole('group', { name: 'Net tax' })).toBeInTheDocument();
  });

  it('draws no ring when a part is too large, with one notice', async () => {
    open([sale('One', { ...untaxed, amount: HUGE }), sale('Two', { ...untaxed, amount: HUGE })]);

    expect(await tableRows('Income')).toContainEqual(['Non-taxed income', 'Too large to show']);
    expect((await view()).queryByRole('group', { name: 'Income' })).toBeNull();
    // Only the charts and breakdowns show income, so the notice is for a figure the tiles lack.
    expect(await notices()).toHaveLength(1);
  });
});

describe('Tax Report "By Book"', () => {
  it('is a table with a row per business Book and one for Home at 1024 px', async () => {
    open(MIXED());

    expect(await tableRows('By Book')).toEqual([
      ['', 'Entries', 'Tax collected', 'Tax paid', 'Net tax'],
      ['Shop', '3', '$13.00 CAD', '$6.50 CAD', '$6.50 CAD'],
      ['Home', '2', '$13.00 CAD', '$6.50 CAD', ''],
    ]);
    expect((await view()).getByText(NOTE)).toBeVisible();
  });

  it('is labelled rows at 320 px, Home with no Net tax', async () => {
    mockMediaWidth(320);
    open(MIXED());

    expect((await view()).getByRole('heading', { name: 'By Book' })).toBeVisible();
    expect(pairs(await figureRow('Home'))).toEqual([
      'Entries2',
      'Tax collected$13.00 CAD',
      'Tax paid$6.50 CAD',
    ]);
    expect(pairs(await figureRow('Shop'))).toContain('Net tax$6.50 CAD');
    expect((await view()).queryByRole('table', { name: 'By Book' })).toBeNull();
  });

  it('keeps the row of an archived business Book that has Entries', async () => {
    const farm = testBook({ id: 'farm' as BookId, name: 'Farm', sortOrder: 2, isArchived: true });
    open([sale('Sale'), sale('Farm sale', { bookId: farm.id })], PAGE, ...bookSeed([farm]));

    expect(await tableRows('By Book')).toContainEqual([
      'Farm',
      '1',
      '$13.00 CAD',
      '$0.00 CAD',
      '$13.00 CAD',
    ]);
  });
});

describe('Tax Report breakdowns', () => {
  it('shows both breakdowns, and no Category rows while the switch is off', async () => {
    open(MIXED());

    expect(pairs(await figureRow('Income breakdown'))).toEqual([
      'Taxed income (pre-tax)$100.00 CAD',
      'Non-taxed income$5.00 CAD',
      'Total income$118.00 CAD',
    ]);
    expect(pairs(await figureRow('Expense breakdown'))).toEqual([
      'Expenses (pre-tax)$50.00 CAD',
      'Tax paid$6.50 CAD',
      'Total expenses$56.50 CAD',
    ]);
    expect(await categorySwitch()).not.toBeChecked();
    expect(childRows(await figureRow('Income breakdown'))).toEqual([]);
  });

  it('adds Category rows that add up, with no Home row under All', async () => {
    open([
      ...MIXED(),
      // A Home Category of its own: it must not show under the return's figures.
      purchase('Home dining', { ...atHome, categoryId: 'cat-dining-out' as CategoryId }),
    ]);
    await section();
    await toggle();

    expect(childRows(await figureRow('Income breakdown'))).toEqual([
      ['Salary', 'Taxed income (pre-tax)$100.00 CAD', 'Non-taxed income$5.00 CAD'],
    ]);
    expect(childRows(await figureRow('Expense breakdown'))).toEqual([
      ['Groceries', 'Expenses (pre-tax)$50.00 CAD', 'Tax paid$6.50 CAD'],
    ]);
  });

  it.each([
    {
      book: 'all',
      // Farm's 10.00 and 5.00 count here; Home's two never do.
      nonTaxed: '$50.00',
      totalIncome: '$163.00',
      expenses: '$75.00',
      totalExpenses: '$81.50',
      dining: '$25.00',
    },
    {
      book: 'shop',
      nonTaxed: '$40.00',
      totalIncome: '$153.00',
      expenses: '$70.00',
      totalExpenses: '$76.50',
      dining: '$20.00',
    },
  ])('orders Category rows by money moved, adding up, with Book $book', async (expected) => {
    const farm = testBook({ id: 'farm' as BookId, name: 'Farm', sortOrder: 2 });
    const business = { ...untaxed, categoryId: 'cat-business-income' as CategoryId };
    const dining = { ...untaxed, categoryId: 'cat-dining-out' as CategoryId };
    open(
      [
        // The smaller row of each side comes first here and in A to Z order.
        purchase('Dining', { ...dining, amount: 2000 as MinorUnits }),
        sale('Fees', { ...business, amount: 4000 as MinorUnits }),
        sale('Sale'),
        purchase('Buy'),
        sale('Farm fees', { ...business, bookId: farm.id, amount: 1000 as MinorUnits }),
        purchase('Farm dining', { ...dining, bookId: farm.id, amount: 500 as MinorUnits }),
        sale('Home sale', { ...atHome, ...untaxed, amount: 70000 as MinorUnits }),
        purchase('Home dining', { ...atHome, ...dining, amount: 50000 as MinorUnits }),
      ],
      `/reports/tax?period=2026-Q3&book=${expected.book}`,
      ...bookSeed([farm]),
    );
    await section();
    await toggle();

    const income = await figureRow('Income breakdown');
    expect(pairs(income)).toEqual([
      'Taxed income (pre-tax)$100.00 CAD',
      `Non-taxed income${expected.nonTaxed} CAD`,
      `Total income${expected.totalIncome} CAD`,
    ]);
    expect(childRows(income)).toEqual([
      ['Salary', 'Taxed income (pre-tax)$100.00 CAD'],
      ['Business Income', `Non-taxed income${expected.nonTaxed} CAD`],
    ]);
    const spent = await figureRow('Expense breakdown');
    expect(pairs(spent)).toEqual([
      `Expenses (pre-tax)${expected.expenses} CAD`,
      'Tax paid$6.50 CAD',
      `Total expenses${expected.totalExpenses} CAD`,
    ]);
    expect(childRows(spent)).toEqual([
      ['Groceries', 'Expenses (pre-tax)$50.00 CAD', 'Tax paid$6.50 CAD'],
      ['Dining Out', `Expenses (pre-tax)${expected.dining} CAD`],
    ]);
  });

  it('shows the too-large notice for a Category part only while the switch is on', async () => {
    // A sale and a refund past the largest total, in two Categories: every total figure is 0.
    // Each is two months, as one read group past the limit would make the totals too large too.
    const huge = (id: string, occurredOn: string, over: Over) =>
      sale(id, { ...untaxed, amount: HUGE, occurredOn: occurredOn as CivilDate, ...over });
    const refund: Over = { direction: 'outflow', categoryId: 'cat-business-income' as CategoryId };
    open([
      huge('Sale Aug', '2026-08-10', {}),
      huge('Sale Sep', '2026-09-10', {}),
      huge('Refund Aug', '2026-08-11', refund),
      huge('Refund Sep', '2026-09-11', refund),
    ]);

    expect(pairs(await figureRow('Income breakdown'))).toContain('Total income$0.00 CAD');
    expect(await notices()).toHaveLength(0);

    await toggle();

    expect(await within(await report()).findAllByRole('link', { name: NOTICE })).toHaveLength(1);
    expect(childRows(await figureRow('Income breakdown'))).toEqual([
      ['Business Income', 'Non-taxed incomeToo large to show'],
      ['Salary', 'Non-taxed incomeToo large to show'],
    ]);

    await toggle();

    await waitFor(async () => {
      expect(await notices()).toHaveLength(0);
    });
  });

  it('keeps both breakdowns for Home, with no Net tax chart', async () => {
    open(MIXED(), HOME_PAGE);

    expect(pairs(await figureRow('Income breakdown'))).toContain('Total income$113.00 CAD');
    expect(pairs(await figureRow('Expense breakdown'))).toContain('Total expenses$56.50 CAD');
    expect((await view()).getByRole('table', { name: 'Income' })).toBeVisible();
    expect((await view()).queryByRole('table', { name: 'Net tax' })).toBeNull();
    expect((await view()).queryByRole('group', { name: 'Net tax' })).toBeNull();
    expect(await tableRows('By Book')).toHaveLength(2);
  });

  it('keeps the switch on across a period, and the tiles year across the switch', async () => {
    open(
      [sale('Sale'), sale('Old sale', { occurredOn: '2025-05-10' as CivilDate })],
      '/reports/tax?period=2025-11-15_2026-09-30&book=all',
    );
    await section();
    await user().click(within(await report()).getByRole('button', { name: 'Previous year' }));
    await toggle();

    expect(within(await report()).getByRole('button', { name: /^Full Year 2025/ })).toBeVisible();

    await user().click(within(await report()).getByRole('button', { name: 'Next year' }));
    await user().click(within(await report()).getByRole('button', { name: /^Q3 2026/ }));

    expect(await within(await report()).findByRole('switch')).toBeChecked();
    expect(childRows(await figureRow('Income breakdown'))).toHaveLength(1);
  });

  it('wraps a long Category name', async () => {
    const long = 'L'.repeat(100);
    open([sale('Sale')], PAGE, {
      sql: 'UPDATE categories SET name = ? WHERE id = ?',
      params: [long, 'cat-salary'],
    });
    await section();
    await toggle();

    expect((await view()).getByText(long, { selector: 'p' })).toHaveClass('wrap-anywhere');
  });
});
