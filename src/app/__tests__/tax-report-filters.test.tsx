// @vitest-environment jsdom
import type { Statement } from '@/db';
import {
  accountStatement,
  entrySeed,
  testAccount,
  type testEntry,
  testTransfer,
} from '@/db/testing';
import {
  type AccountId,
  type CivilDate,
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  type MinorUnits,
} from '@/domain';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { renderApp } from './helpers/render-app';
import { purchase as shopPurchase, sale, taxSeed } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

type Over = Parameters<typeof testEntry>[0];

/** A Groceries expense of the Shop with `tax` minor units of tax in it. */
const purchase = (id: string, tax: number, over: Over = {}) =>
  shopPurchase(id, { amount: (tax * 10) as MinorUnits, taxAmount: tax as MinorUnits, ...over });

// Q3: to pay 13.00 - 6.50 - 2.60 = 3.90; Business Chequing alone 6.50; Groceries alone 9.10 to
// get back. The only Entry before 2026 is on Cash.
const ENTRIES = [
  sale('Sale'),
  purchase('Paint', 650),
  purchase('Fuel', 260, { accountId: DEFAULT_ACCOUNT_ID }),
  purchase('Old', 100, { accountId: DEFAULT_ACCOUNT_ID, occurredOn: '2025-03-01' as CivilDate }),
];
const PAGE = '/reports/tax?period=2026-Q3&book=all';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const setup = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

function open(path = PAGE, entries = ENTRIES, more: readonly Statement[] = []) {
  const seed = taxSeed(...more, ...entrySeed(entries));
  const rendered = renderApp({ path, historyKey: 'k1', seed });
  const query = () => new URLSearchParams(rendered.router.state.location.search);
  return { ...rendered, query, user: setup() };
}

type App = ReturnType<typeof open>;

const report = () => screen.findByRole('region', { name: 'Tax Report' });
const button = async (name: string | RegExp) =>
  within(await report()).findByRole('button', { name });
const figures = async () => within(await report()).findByRole('region', { name: 'CAD' });
const list = async () => within(await report()).findByRole('region', { name: 'Taxed entries' });
/** The amount of the "Net tax" tile. */
const netTile = async () => {
  const title = within(await figures()).getByText('Net tax', { selector: 'p' });
  return title.parentElement?.textContent.replace(/^Net tax|Collected.*$/g, '') ?? '';
};

async function openPanel(app: App) {
  await app.user.click(await button('Filters'));
  return screen.findByRole('dialog', { name: 'Filters' });
}

async function applyFilters(app: App, ...names: string[]) {
  const dialog = await openPanel(app);
  for (const name of names) {
    await app.user.click(await within(dialog).findByRole('checkbox', { name }));
  }
  await app.user.click(within(dialog).getByRole('button', { name: 'Apply' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
}

const badge = async (count: number) =>
  within(await report()).findByText(
    count === 1 ? '1 extra filter on' : `${String(count)} extra filters on`,
  );

/** The page narrowed to Business Chequing: the sale and the Shop's own purchase. */
async function expectAccountNarrowed() {
  expect(await badge(1)).toBeInTheDocument();
  await waitFor(async () => {
    expect(await netTile()).toMatch(/^\D*6\.50/);
  });
}

describe('the Filters panel of a Tax Report', () => {
  it('offers Currency, and no period, Entry type or Direction', async () => {
    const app = open();
    await figures();
    const dialog = await openPanel(app);
    expect(within(dialog).getByRole('heading', { name: 'Currency' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('heading', { name: 'Direction' })).toBeNull();
    expect(within(dialog).queryByRole('heading', { name: 'Entry type' })).toBeNull();
    expect(dialog).not.toHaveTextContent(/date|period/i);
  });

  it('gives focus back to the "Filters" button when it closes', async () => {
    const app = open();
    await figures();
    const dialog = await openPanel(app);
    await app.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(async () => {
      expect(await button('Filters')).toHaveFocus();
    });
  });

  it.each([
    [
      'an Account',
      'Business Chequing',
      /6\.50 CADTo pay/,
      /^Q3 2026, Net \D*6\.50/,
      ['Sale', 'Paint'],
    ],
    [
      'a Category',
      'Groceries',
      /9\.10 CADTo get back/,
      /^Q3 2026, Net \D*9\.10/,
      ['Paint', 'Fuel'],
    ],
  ])('narrows the figures, the tile and the list to %s', async (_, choice, net, tile, titles) => {
    const app = open();
    await waitFor(async () => {
      expect(await netTile()).toMatch(/^\D*3\.90/);
    });
    expect(await list()).toHaveTextContent('3 entries');
    await applyFilters(app, choice);

    await waitFor(async () => {
      expect(await netTile()).toMatch(net);
    });
    expect(await button(tile)).toBeInTheDocument();
    await waitFor(async () => {
      expect(await list()).toHaveTextContent('2 entries');
    });
    const rows = within(await list()).getAllByRole('button');
    expect(rows).toHaveLength(2);
    for (const title of titles) {
      expect(within(await list()).getByRole('button', { name: new RegExp(title) })).toBeVisible();
    }
  });

  it('narrows the figures and the list to one currency', async () => {
    const usd = 'USD' as CurrencyCode;
    const dollars = accountStatement(
      testAccount({ id: 'usd' as AccountId, name: 'Dollar Account', currency: usd }),
    );
    const dollarSale = sale('Dollars', { accountId: 'usd' as AccountId, currency: usd });
    const app = open(PAGE, [...ENTRIES, dollarSale], [dollars]);
    await figures();
    await applyFilters(app, 'USD');

    await waitFor(async () => {
      expect(within(await report()).queryByRole('region', { name: 'CAD' })).toBeNull();
    });
    expect(await within(await report()).findByRole('region', { name: 'USD' })).toBeInTheDocument();
    expect(await list()).toHaveTextContent('1 entry');
    expect(within(await list()).getByRole('button', { name: /Dollars/ })).toBeVisible();
  });

  it('counts a Loan Payment of the Account with no tax, and never a Transfer', async () => {
    const cash = { accountId: DEFAULT_ACCOUNT_ID };
    const app = open(PAGE, [
      sale('Sale'),
      purchase('Repayment', 650, { ...cash, kind: 'loan-payment' }),
      ...testTransfer('Move', 'biz' as AccountId, DEFAULT_ACCOUNT_ID, {
        occurredOn: '2026-08-10' as CivilDate,
        amount: 5000 as MinorUnits,
      }),
    ]);
    await figures();
    await applyFilters(app, 'Cash');
    await waitFor(async () => {
      expect(await netTile()).toMatch(/^\D*0\.00/);
    });
    expect(within(await report()).queryByRole('region', { name: 'Taxed entries' })).toBeNull();
    expect(await report()).not.toHaveTextContent(/50\.00|Move/);
  });

  it('says so under the period when nothing is left', async () => {
    const app = open('/reports/tax?period=2026-Q3&book=all', [sale('Sale')]);
    await figures();
    await applyFilters(app, 'Cash');
    const region = await report();
    expect(await within(region).findByText('No paid entries in Q3 2026')).toBeInTheDocument();
    expect(
      within(region).getByText('Pick another period, or clear some filters.'),
    ).toBeInTheDocument();
    expect(within(region).queryByRole('region', { name: 'Taxed entries' })).toBeNull();
    expect(await badge(1)).toBeInTheDocument();
  });

  it('keeps the years offered', async () => {
    const app = open();
    await figures();
    await applyFilters(app, 'Business Chequing');
    await expectAccountNarrowed();
    expect(await button('Previous year')).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('carries the choices into the link of the too-large notice', async () => {
    const huge = 9_000_000_000_000_000 as MinorUnits;
    const app = open(PAGE, [
      sale('One', { amount: huge, taxAmount: huge }),
      sale('Two', { amount: huge, taxAmount: huge }),
    ]);
    await figures();
    await applyFilters(app, 'Business Chequing');
    await badge(1);
    await waitFor(async () => {
      expect(
        within(await report()).getByRole('link', { name: 'Show largest amounts' }),
      ).toHaveAttribute('href', expect.stringContaining('account=biz'));
    });
  });
});

describe('the extra filters of a Tax Report', () => {
  it('counts them in a badge, and draws neither badge nor Clear without one', async () => {
    const app = open();
    await figures();
    expect(await report()).not.toHaveTextContent(/extra filter/);
    expect(within(await report()).queryByRole('button', { name: /Clear/ })).toBeNull();
    await applyFilters(app, 'Business Chequing');
    expect(await badge(1)).toBeInTheDocument();
    expect(await button('Filters')).toBeInTheDocument();
    await applyFilters(app, 'Groceries');
    expect(await badge(2)).toBeInTheDocument();
  });

  it('are cleared by "Clear extra filters", which leaves the period, Book and switch', async () => {
    const app = open('/reports/tax?period=2026-Q3&book=shop');
    await figures();
    await app.user.click(await button('Previous year'));
    await app.user.click(await button('Next year'));
    await app.user.click(
      within(await report()).getByRole('switch', { name: 'Category breakdown' }),
    );
    await applyFilters(app, 'Business Chequing');
    await expectAccountNarrowed();
    const address = app.router.state.location.search;

    await app.user.click(await button('Clear extra filters'));

    await waitFor(async () => {
      expect(await netTile()).toMatch(/^\D*3\.90/);
    });
    expect(await report()).not.toHaveTextContent(/extra filter/);
    expect(await button('Filters')).toHaveFocus();
    expect(app.router.state.location.search).toBe(address);
    expect(
      within(await report()).getByRole('switch', { name: 'Category breakdown' }),
    ).toBeChecked();
  });

  it.each([
    ['another period', 'Aug 2026', 'period', '2026-08'],
    ['another year', 'Previous year', 'period', '2025-Q3'],
  ])('stay with %s', async (_, name, key, value) => {
    const app = open();
    await figures();
    await applyFilters(app, 'Business Chequing');
    await expectAccountNarrowed();
    await app.user.click(await button(name));
    await waitFor(() => {
      expect(app.query().get(key)).toBe(value);
    });
    expect(await badge(1)).toBeInTheDocument();
  });

  it('stay with another Book', async () => {
    const app = open();
    await figures();
    await applyFilters(app, 'Business Chequing');
    await expectAccountNarrowed();
    await app.user.click(within(await report()).getByRole('radio', { name: /Shop|Business/ }));
    await waitFor(() => {
      expect(app.query().get('book')).not.toBe('all');
    });
    await expectAccountNarrowed();
  });

  it('stay when the Category breakdown is switched', async () => {
    const app = open();
    await figures();
    await applyFilters(app, 'Business Chequing');
    await app.user.click(
      within(await report()).getByRole('switch', { name: 'Category breakdown' }),
    );
    await expectAccountNarrowed();
  });

  it('stay after a move to another report tab and back', async () => {
    const app = open();
    await figures();
    await applyFilters(app, 'Business Chequing');
    await expectAccountNarrowed();
    await app.user.click(await screen.findByRole('tab', { name: 'Monthly Ledger' }));
    await screen.findByRole('heading', { name: 'Monthly Notebook Ledger' });
    await app.user.click(await screen.findByRole('tab', { name: 'Tax' }));
    await expectAccountNarrowed();
  });
});

describe('the extra filters behind a dialog', () => {
  it('stay as they are, whatever is asked of the page', async () => {
    const app = open();
    await figures();
    await applyFilters(app, 'Business Chequing');
    await expectAccountNarrowed();
    await app.user.click(within(await list()).getByRole('button', { name: /Paint/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    // The form is there, and with it a Cancel that closes.
    await within(dialog).findByLabelText('Amount');

    const behind = within(screen.getByRole('region', { name: 'Tax Report', hidden: true }));
    act(() => {
      behind.getByRole('button', { name: 'Clear extra filters', hidden: true }).click();
      behind.getByRole('switch', { name: 'Category breakdown', hidden: true }).click();
    });
    expect(behind.getByText('1 extra filter on')).toBeInTheDocument();

    await app.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await expectAccountNarrowed();
    const breakdown = within(await report()).getByRole('switch', { name: 'Category breakdown' });
    expect(breakdown).not.toBeChecked();
  });
});

describe('a stored Tax Report session', () => {
  it('that holds no panel part is read as empty', async () => {
    window.sessionStorage.setItem(
      'reports-tax:k1',
      JSON.stringify({ tilesYear: null, categoriesOn: true }),
    );
    open();
    await figures();
    expect(await report()).not.toHaveTextContent(/extra filter/);
    expect(
      within(await report()).getByRole('switch', { name: 'Category breakdown' }),
    ).not.toBeChecked();
  });
});

describe('the opening period of a Tax Report', () => {
  it('is never narrowed by the extra filters', async () => {
    window.sessionStorage.setItem(
      'reports-tax:k1',
      JSON.stringify({
        tilesYear: null,
        categoriesOn: false,
        panel: `account=${DEFAULT_ACCOUNT_ID}`,
        minAmount: '',
        maxAmount: '',
      }),
    );
    // The only tax of last year is on Business Chequing; the filter keeps Cash alone.
    const app = open('/reports/tax', [sale('Sale', { occurredOn: '2025-08-10' as CivilDate })]);
    await waitFor(() => {
      expect(app.query().get('period')).toBe('2025');
    });
    expect(await badge(1)).toBeInTheDocument();
  });
});

describe('the reads of the Filters panel', () => {
  it.each([
    ['Accounts', /FROM accounts/],
    ['Budgets', /FROM budgets ORDER BY/],
  ])('say so when the %s fail, and Retry reads them again', async (_, match) => {
    const controlled = controlledStart(taxSeed(...entrySeed(ENTRIES)));
    controlled.control.failReads = match;
    renderApp({ path: PAGE, start: controlled.start });
    const user = setup();
    const failed = 'Could not load the Tax report for this period.';
    expect(await within(await report()).findByText(failed)).toBeInTheDocument();
    expect(within(await report()).queryByRole('region', { name: 'CAD' })).toBeNull();
    controlled.control.failReads = null;
    await act(async () => {
      await user.click(await button('Retry'));
    });
    expect(await figures()).toBeInTheDocument();
  });
});
