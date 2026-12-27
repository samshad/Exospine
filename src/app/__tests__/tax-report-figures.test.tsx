// @vitest-environment jsdom
import { bookSeed, entrySeed, testBook, type testEntry } from '@/db/testing';
import {
  type BookId,
  type CategoryId,
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  HOME_BOOK_ID,
  type MinorUnits,
  type TaxRate,
} from '@/domain';
import { moneyText } from '@/test/money-text';
import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearMediaWidth, mockMediaWidth } from '@/test/mock-media-width';
import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { purchase, sale, SHOP, TAX_ON, taxSeed } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

type Over = Parameters<typeof testEntry>[0];

const PAGE = '/reports/tax?period=2026-Q3&book=all';
const USD = 'USD' as CurrencyCode;
/** Two of these are past the largest total the app can show. */
const HUGE = 9_000_000_000_000_000 as MinorUnits;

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

function open(entries: ReturnType<typeof testEntry>[], path = PAGE) {
  return renderApp({ path, seed: taxSeed(...entrySeed(entries)) });
}

const report = () => screen.findByRole('region', { name: 'Tax Report' });
/** One currency's section, once its figures are in. */
const section = async (currency = 'CAD') =>
  within(await report()).findByRole('region', { name: currency });

/** The text of the tile titled `title`: its title, amount and detail run together. */
async function tileText(title: string, currency = 'CAD'): Promise<string> {
  const heading = within(await section(currency)).getByText(title, { selector: 'p' });
  return heading.parentElement?.textContent ?? '';
}

const hasTile = async (title: string) =>
  within(await section()).queryByText(title, { selector: 'p' }) !== null;

describe('Tax Report figures', () => {
  it('shows the tax collected on business income, under the note', async () => {
    open([sale('Sale')]);

    expect(await tileText('Tax collected')).toBe('Tax collected$13.00 CADOn business income');
    expect(await section()).toHaveTextContent(
      'Business Books only · Tax is included in the total price',
    );
  });

  it('shows the tax paid on business purchases', async () => {
    open([sale('Sale'), purchase('Buy')]);

    expect(await tileText('Tax paid')).toBe('Tax paid$6.50 CADOn business purchases');
  });

  it('says so when a period has no tax paid, and none collected', async () => {
    open([sale('Plain', { taxRate: null, taxAmount: null })]);

    expect(await tileText('Tax collected')).toBe(
      'Tax collected$0.00 CADNo tax collected in this period',
    );
    expect(await tileText('Tax paid')).toBe('Tax paid$0.00 CADNo tax paid in this period');
  });

  it.each([
    ['To pay', [sale('Sale'), purchase('Buy')], '$6.50 CAD'],
    ['To get back', [purchase('Buy')], '$6.50 CAD'],
    [
      'Nothing to pay',
      [sale('Sale'), purchase('Buy', { taxAmount: 1300 as MinorUnits })],
      '$0.00 CAD',
    ],
  ])('words the net tax "%s"', async (word, entries, amount) => {
    open(entries);

    // No-break spaces: the line may wrap after "·", never inside the formula.
    const formula = 'Collected\u00a0−\u00a0paid';
    expect(await tileText('Net tax')).toBe(`Net tax${amount}${word} · ${formula}`);
  });

  it('shows the Home tax tiles apart from the return while Home is in view', async () => {
    open([sale('Sale'), purchase('Home buy', { bookId: HOME_BOOK_ID })]);

    expect(await tileText('Home tax paid')).toBe('Home tax paid$6.50 CADNot part of business tax');
    expect(await tileText('Home tax collected')).toBe(
      'Home tax collected$0.00 CADNot part of business tax',
    );
    expect(await tileText('Tax paid')).toBe('Tax paid$0.00 CADNo tax paid in this period');
  });

  it('shows only the two Home tiles with Home alone', async () => {
    open([sale('Home sale', { bookId: HOME_BOOK_ID })], '/reports/tax?period=2026-Q3&book=home');

    expect(await tileText('Home tax collected')).toBe(
      'Home tax collected$13.00 CADNot part of business tax',
    );
    expect(await hasTile('Net tax')).toBe(false);
    expect(await hasTile('Tax collected')).toBe(false);
    expect(await hasTile('Tax paid')).toBe(false);
    expect(await section()).not.toHaveTextContent(/On business|Business Books only/);
    expect(await section()).toHaveTextContent('Tax is included in the total price');
  });

  it('keeps each currency in its own section, with a badge only when there are several', async () => {
    open([sale('Sale'), sale('Dollar sale', { currency: USD, taxAmount: 700 as MinorUnits })]);

    expect(await tileText('Tax collected', 'CAD')).toMatch(/13\.00/);
    expect(await tileText('Tax collected', 'USD')).toMatch(/7\.00/);
    expect(within(await section('CAD')).getByText('CAD', { exact: true })).toBeVisible();
    expect(await report()).not.toHaveTextContent(/20\.00/);
  });

  it('draws no currency badge with one currency', async () => {
    open([sale('Sale')]);

    expect(within(await section()).queryByText('CAD', { exact: true })).toBeNull();
  });

  it('says "Too large to show", with one notice on the screen', async () => {
    const huge = { amount: HUGE, taxAmount: HUGE };
    open([
      sale('One', huge),
      sale('Two', huge),
      sale('Three', { ...huge, currency: USD }),
      sale('Four', { ...huge, currency: USD }),
    ]);

    expect(await tileText('Tax collected', 'CAD')).toContain('Too large to show');
    expect(await tileText('Net tax', 'USD')).toBe(
      'Net taxToo large to showCollected\u00a0−\u00a0paid',
    );
    const notices = within(await report()).getAllByRole('link', { name: 'Show largest amounts' });
    expect(notices).toHaveLength(1);
    expect(notices[0]).toHaveAttribute(
      'href',
      '/entries?from=2026-07-01&to=2026-09-30&sort=largest',
    );
  });
});

/** HST at two rates, one GST purchase. */
const TWO_LABELS = () => [
  sale('Old HST', { taxLabel: 'HST' }),
  sale('New HST', { taxLabel: 'HST', taxRate: 15000 as TaxRate, taxAmount: 1500 as MinorUnits }),
  purchase('GST buy', { taxLabel: 'GST' }),
];

/** The labelled "By tax" rows alone: the section holds other lists too. */
async function byTaxRows(currency = 'CAD'): Promise<HTMLElement[]> {
  const heading = within(await section(currency)).getByRole('heading', { name: 'By tax' });
  const block = heading.parentElement;
  if (block === null) throw new Error('no "By tax" block');
  return within(block).getAllByRole('listitem');
}

describe('Tax Report "By tax"', () => {
  it('draws a table from 640 px, one row per label', async () => {
    mockMediaWidth(640);
    open(TWO_LABELS());

    const table = within(await section()).getByRole('table', { name: 'By tax' });
    // Equal columns: a long typed label never squeezes the amounts.
    expect(table).toHaveClass('table-fixed');
    const rows = within(table)
      .getAllByRole('row')
      .map((row) => Array.from(row.children, (cell) => cell.textContent));
    expect(rows).toEqual([
      ['', 'Tax collected', 'Tax paid', 'Net tax'],
      ['GST', '$0.00 CAD', '$6.50 CAD', moneyText('−$6.50 CAD')],
      ['HST', '$28.00 CAD', '$0.00 CAD', '$28.00 CAD'],
    ]);
  });

  it('sets the Net tax semibold in the table, and no other figure', async () => {
    mockMediaWidth(640);
    open(TWO_LABELS());

    const table = within(await section()).getByRole('table', { name: 'By tax' });
    const gst = within(table).getByRole('row', { name: /^GST/ });
    expect(within(gst).getByText(moneyText('−$6.50 CAD'))).toHaveClass('font-semibold');
    expect(within(gst).getByText('$6.50 CAD')).not.toHaveClass('font-semibold');
  });

  it('draws labelled rows below 640 px', async () => {
    mockMediaWidth(320);
    open(TWO_LABELS());

    const view = within(await section());
    expect(view.getByRole('heading', { name: 'By tax' })).toBeVisible();
    expect(view.queryByRole('table', { name: 'By tax' })).toBeNull();
    expect((await byTaxRows()).map((item) => item.textContent)).toEqual([
      moneyText('GSTTax collected$0.00 CADTax paid$6.50 CADNet tax−$6.50 CAD'),
      'HSTTax collected$28.00 CADTax paid$0.00 CADNet tax$28.00 CAD',
    ]);
  });

  it('reads tax with no label as "Tax"', async () => {
    mockMediaWidth(320);
    open([sale('HST', { taxLabel: 'HST' }), sale('Unlabelled')]);

    const items = await byTaxRows();
    expect(items.map((item) => item.querySelector('p')?.textContent)).toEqual(['HST', 'Tax']);
  });

  it('is left out with one label, also beside untaxed Entries', async () => {
    open([sale('HST', { taxLabel: 'HST' }), sale('Plain', { taxRate: null, taxAmount: null })]);

    expect(await section()).not.toHaveTextContent('By tax');
  });
});

describe('Tax Report figure rules on the screen', () => {
  it('takes a Refund off its side and counts only Posted Entries', async () => {
    open([
      sale('Sale'),
      // Money back to a customer: an outflow in an income Category lowers tax collected.
      sale('Refund', {
        direction: 'outflow',
        amount: 1130 as MinorUnits,
        taxAmount: 130 as MinorUnits,
      }),
      sale('Unpaid', { status: 'scheduled' }),
    ]);

    expect(await tileText('Tax collected')).toBe('Tax collected$11.70 CADOn business income');
  });

  it('counts a payment on a No-account Loan as an expense with no tax', async () => {
    open([
      sale('Sale'),
      sale('Payment', {
        kind: 'loan-payment',
        direction: 'outflow',
        categoryId: 'cat-groceries' as CategoryId,
        accountId: null,
        loanId: 'fridge',
      }),
    ]);

    expect(await tileText('Tax paid')).toBe('Tax paid$0.00 CADNo tax paid in this period');
    expect(await tileText('Net tax')).toContain('$13.00 CAD');
  });
});

describe('Tax Report figures while they load', () => {
  // The period's figures are in, but the first year is not: the page is still loading.
  it('shows no figure until every read is in', async () => {
    const controlled = controlledStart(taxSeed(...entrySeed([sale('Sale')])));
    controlled.control.holdReads = {
      match: /MIN\(e\.occurred_on\)/,
      until: new Promise<void>(() => undefined),
    };
    renderApp({ path: PAGE, start: controlled.start });

    const page = await report();
    expect(await within(page).findByRole('button', { name: /^Q3 2026/ })).toBeVisible();
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
    expect(within(page).queryByRole('region', { name: 'CAD' })).toBeNull();
    expect(page).not.toHaveTextContent(/Tax collected|13\.00/);
  });
});

const HOME_PAGE = '/reports/tax?period=2026-Q3&book=home';
const BUSINESS_TILES = ['Tax collected', 'Tax paid', 'Net tax'];
const HOME_TILES = ['Home tax paid', 'Home tax collected'];

/** The titles of the tiles the CAD section draws. */
async function tilesShown(): Promise<string[]> {
  const view = within(await section());
  return [...BUSINESS_TILES, ...HOME_TILES].filter(
    (title) => view.queryByText(title, { selector: 'p' }) !== null,
  );
}

const notices = async () =>
  within(await report()).queryAllByRole('link', { name: 'Show largest amounts' });

/** Two Entries past the largest total in each of CAD and USD. */
const hugeInBoth = (over: Over) =>
  ['CAD' as CurrencyCode, USD].flatMap((currency) =>
    ['One', 'Two'].map((n) =>
      sale(`${n} ${currency}`, { ...over, amount: HUGE, taxAmount: HUGE, currency }),
    ),
  );

describe('Tax Report figures past the largest total', () => {
  it('says so on a Home tile, with one notice for several currencies', async () => {
    open(hugeInBoth({ bookId: HOME_BOOK_ID }));

    expect(await tileText('Home tax collected', 'CAD')).toContain('Too large to show');
    expect(await tileText('Home tax collected', 'USD')).toContain('Too large to show');
    expect(await tileText('Tax collected', 'CAD')).toContain('$0.00');
    expect(await notices()).toHaveLength(1);
  });

  it('says so in a "By tax" row, with one notice for several currencies', async () => {
    mockMediaWidth(320);
    open([
      ...hugeInBoth({ taxLabel: 'HST' }),
      purchase('GST CAD', { taxLabel: 'GST' }),
      purchase('GST USD', { taxLabel: 'GST', currency: USD }),
    ]);

    for (const currency of ['CAD', 'USD']) {
      const rows = await byTaxRows(currency);
      expect(rows[1]?.textContent).toMatch(/^HSTTax collectedToo large to show/);
    }
    expect(await notices()).toHaveLength(1);
  });
});

describe('Tax Report sections by Book and currency', () => {
  it('puts two rates of one label in one row', async () => {
    mockMediaWidth(320);
    open([...TWO_LABELS().slice(0, 2), sale('Unlabelled')]);

    const rows = await byTaxRows();
    expect(rows.map((row) => row.querySelector('p')?.textContent)).toEqual(['HST', 'Tax']);
    expect(rows[0]).toHaveTextContent('Tax collected$28.00 CAD');
  });

  it.each([
    ['All', PAGE],
    ['Home', HOME_PAGE],
  ])('shows only the Home tiles with %s and no Business Book', async (_, path) => {
    const atHome = sale('Home sale', { bookId: HOME_BOOK_ID, accountId: DEFAULT_ACCOUNT_ID });
    renderApp({ path, seed: [...ONBOARDED, TAX_ON, ...entrySeed([atHome])] });

    expect(await tilesShown()).toEqual(HOME_TILES);
    expect(await section()).toHaveTextContent('Tax is included in the total price');
    expect(await section()).not.toHaveTextContent('Business Books only');
  });

  it('shows the Business tiles when the only Business Books are archived', async () => {
    const archive = { sql: 'UPDATE books SET is_archived = 1 WHERE id = ?', params: [SHOP.id] };
    renderApp({ path: PAGE, seed: taxSeed(...entrySeed([sale('Sale')]), archive) });

    expect(await tileText('Tax collected')).toBe('Tax collected$13.00 CADOn business income');
    expect(await tilesShown()).toEqual(BUSINESS_TILES);
    expect(await section()).toHaveTextContent('Business Books only');
  });

  it('shows the business note and no Home tile with one Business Book picked', async () => {
    // A Business Book is offered by itself only when there are two.
    const farm = testBook({ id: 'farm' as BookId, name: 'Farm', sortOrder: 2 });
    const entries = [sale('Sale'), purchase('Home buy', { bookId: HOME_BOOK_ID })];
    renderApp({
      path: `/reports/tax?period=2026-Q3&book=${SHOP.id}`,
      seed: taxSeed(...bookSeed([farm]), ...entrySeed(entries)),
    });

    expect(await tilesShown()).toEqual(BUSINESS_TILES);
    expect(await section()).toHaveTextContent(
      'Business Books only · Tax is included in the total price',
    );
  });

  it('gives a currency only Home uses its own section, with zero Business figures', async () => {
    open([sale('Sale'), sale('Home dollar', { bookId: HOME_BOOK_ID, currency: USD })]);

    expect(await tileText('Tax collected', 'USD')).toMatch(
      /^Tax collected\D*0\.00 USDNo tax collected in this period$/,
    );
    expect(await tileText('Tax paid', 'USD')).toMatch(/0\.00 USDNo tax paid in this period$/);
    expect(await tileText('Home tax collected', 'USD')).toMatch(/13\.00 USDNot part/);
    expect(await tileText('Home tax collected', 'CAD')).toMatch(/0\.00 CADNot part/);
  });
});
