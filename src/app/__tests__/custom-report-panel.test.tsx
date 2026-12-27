import { accountStatement, bookSeed, entrySeed, testAccount, testBook } from '@/db/testing';
import {
  CUSTOM_REPORT_STATE_VERSION,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type AccountId,
  type BookId,
  type BookScope,
  type CategoryId,
  type CurrencyCode,
  type MinorUnits,
} from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { dec } from './helpers/ledger-seed';
import { ONBOARDED } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', sortOrder: 1 });
const STUDIO = testBook({ id: 'studio' as BookId, name: 'Design Studio', sortOrder: 2 });
const OLD = testBook({ id: 'old' as BookId, name: 'Old Venture', sortOrder: 3, isArchived: true });
const OLD_ARCHIVED = { sql: "UPDATE books SET is_archived = 1 WHERE id = 'old'", params: [] };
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
/** Three Posted Entries this month: an expense, an income and a taxed expense. */
const ENTRIES = entrySeed([
  dec('Coffee', '2026-12-03'),
  dec('Pay', '2026-12-05', {
    direction: 'inflow',
    categoryId: 'cat-salary' as CategoryId,
    amount: 50000 as MinorUnits,
  }),
  dec('Taxed', '2026-12-06', { taxRate: 13000 as never, taxAmount: 130 as MinorUnits }),
]);
const SEED = [...ONBOARDED, ...bookSeed([SHOP]), ...ENTRIES];
const remember = (filter: Partial<typeof EMPTY_REPORT_FILTER>) => ({
  sql: "INSERT INTO device_preferences (key, value) VALUES ('customReportLast', ?)",
  params: [
    customReportStateJson({
      version: CUSTOM_REPORT_STATE_VERSION,
      filter: { ...EMPTY_REPORT_FILTER, ...filter },
      view: DEFAULT_VIEW_SETTINGS,
    }),
  ],
});
const phone = () => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
};
const scopeOf = (scope: BookScope) => {
  act(() => {
    useBookScopeStore.setState({ scope });
  });
};
const open = (path = '/reports/custom', seed: Parameters<typeof openSummary>[1] = SEED) =>
  openSummary(path, seed);
const address = (router: { state: { location: { search: string } } }) =>
  decodeURIComponent(router.state.location.search);
const headings = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);

beforeEach(() => {
  startSummaryDay();
});
afterEach(() => {
  endSummaryDay();
});

describe('Report Filters panel', () => {
  it('names only the groups shown in its subtitle', async () => {
    const cases: [readonly (typeof TAX_ON)[], readonly BookId[], string][] = [
      [[TAX_ON], [SHOP.id], 'Filter entries by period, book, tax, accounts, or amount.'],
      [[], [SHOP.id], 'Filter entries by period, book, accounts, or amount.'],
      [[TAX_ON], [], 'Filter entries by period, tax, accounts, or amount.'],
      [[], [], 'Filter entries by period, accounts, or amount.'],
    ];
    for (const [settings, books, text] of cases) {
      const extra = books.length === 0 ? [] : bookSeed([SHOP]);
      const { unmount } = open('/reports/custom', [...ONBOARDED, ...settings, ...extra]);
      expect(await screen.findByRole('heading', { name: 'Report Filters' })).toBeInTheDocument();
      expect(screen.getByText(text)).toBeInTheDocument();
      unmount();
    }
  });

  it('holds the four groups in order and applies every change at once', async () => {
    const { user, router } = open();
    await screen.findByRole('heading', { name: 'Report Filters' });
    const shown = headings().filter((name) =>
      ['Timeline', 'Accounts and Books', 'What', 'Search and amount'].includes(name),
    );
    expect(shown).toEqual(['Timeline', 'Accounts and Books', 'What', 'Search and amount']);
    const income = screen.getByRole('radio', { name: 'Income' });
    await waitFor(() => {
      expect(income).toBeEnabled();
    });
    await user.click(income);
    await waitFor(() => {
      expect(address(router)).toContain('side=income');
    });
    expect(screen.queryByRole('button', { name: /^(Apply|Cancel)$/ })).toBeNull();
  });

  it('keeps the view-bar and Timeline period selectors on one period, inside named groups', async () => {
    const { user, router } = open();
    const panel = await screen.findByRole('complementary', { name: 'Report Filters' });
    const timeline = within(panel).getByRole('group', { name: 'Timeline' });
    const inTimeline = () => within(timeline).getByRole('button', { name: /^Period: / });
    const inViewBar = () =>
      screen.getAllByRole('button', { name: /^Period: / }).find((b) => !panel.contains(b));
    expect(inTimeline()).toHaveAccessibleName('Period: This month');
    expect(inViewBar()).toHaveAccessibleName('Period: This month');
    await waitFor(() => {
      expect(inTimeline()).toBeEnabled();
    });
    await user.click(inTimeline());
    await user.click(await screen.findByRole('menuitemradio', { name: 'Last month' }));
    await waitFor(() => {
      expect(inViewBar()).toHaveAccessibleName('Period: Last month');
    });
    expect(address(router)).toContain('period=rp-last-month');
    const viewBar = inViewBar();
    if (viewBar === undefined) throw new Error('The view-bar period selector is missing');
    await user.click(viewBar);
    await user.click(await screen.findByRole('menuitemradio', { name: 'Today' }));
    await waitFor(() => {
      expect(inTimeline()).toHaveAccessibleName('Period: Today');
    });
  });

  it('lists Books for 0, 1 and several Business Books and the archived one', async () => {
    const none = open('/reports/custom', ONBOARDED);
    await screen.findByRole('heading', { name: 'Report Filters' });
    expect(screen.queryByRole('group', { name: 'Books' })).toBeNull();
    none.unmount();
    const one = open();
    const books = await screen.findByRole('group', { name: 'Books' });
    expect(
      within(books)
        .getAllByRole('checkbox')
        .map((c) => c.closest('label')?.textContent),
    ).toEqual(['All books', 'Home', 'Beta Shop']);
    one.unmount();
    open('/reports/custom', [...SEED, ...bookSeed([STUDIO, OLD]), OLD_ARCHIVED]);
    const several = await screen.findByRole('group', { name: 'Books' });
    expect(
      within(several)
        .getAllByRole('checkbox')
        .map((c) => c.closest('label')?.textContent),
    ).toEqual(['All books', 'Home', 'Business', 'Beta Shop', 'Design Studio', 'Old Venture']);
    expect(within(several).getByText('Archived')).toBeInTheDocument();
  });

  it('mixes Book picks in the address and "All books" clears them', async () => {
    const { user, router } = open('/reports/custom?period=rp-this-month&books=home&view=list');
    await user.click(await screen.findByRole('checkbox', { name: 'Beta Shop' }));
    await waitFor(() => {
      expect(address(router)).toContain('books=home,shop');
    });
    await user.click(screen.getByRole('checkbox', { name: 'All books' }));
    await waitFor(() => {
      expect(address(router)).not.toContain('books=');
    });
  });

  it('hides the Tax group while Tax is off and shows it with its rate field while on', async () => {
    const off = open();
    await screen.findByRole('heading', { name: 'Report Filters' });
    expect(screen.queryByRole('radio', { name: 'With tax' })).toBeNull();
    off.unmount();
    const { user } = open('/reports/custom', [...SEED, TAX_ON]);
    expect(await screen.findByRole('radio', { name: 'Any' })).toBeInTheDocument();
    const specific = screen.getByRole('radio', { name: 'Specific rate' });
    await waitFor(() => {
      expect(specific).toBeEnabled();
    });
    await user.click(specific);
    const rate = await screen.findByLabelText('Rate (%)');
    const hint = screen.getByText('e.g. 13 or 14');
    await user.type(rate, '1');
    expect(rate).toHaveAttribute('aria-describedby', hint.id);
    await user.type(rate, '23');
    const error = await screen.findByText('Enter a tax rate from 0 to 99.99%.');
    expect(rate).toHaveAttribute('aria-describedby', `${hint.id} ${error.id}`);
    expect(error.id).not.toBe('');
  });

  it('lists every currency in use with no "All" row, and greys one the chosen accounts do not use', async () => {
    const usd = accountStatement(
      testAccount({ id: DOLLARS, name: 'Dollars', currency: 'USD' as CurrencyCode }),
    );
    const seed = [
      ...SEED,
      usd,
      ...entrySeed([
        dec('Dollar', '2026-12-09', { accountId: DOLLARS, currency: 'USD' as CurrencyCode }),
      ]),
    ];
    const { user, router } = open(
      `/reports/custom?period=rp-this-month&accounts=${DOLLARS}&currencies=CAD&view=list`,
      seed,
    );
    const currency = await screen.findByRole('group', { name: 'Currency' });
    expect(
      within(currency)
        .getAllByRole('checkbox')
        .map((c) => c.closest('label')?.textContent),
    ).toEqual(['CAD', 'USD']);
    expect(within(currency).getByText('None of the chosen accounts use CAD')).toBeInTheDocument();
    await user.click(within(currency).getByRole('checkbox', { name: 'CAD' }));
    await waitFor(() => {
      expect(address(router)).not.toContain('currencies=');
    });
    await user.click(within(currency).getByRole('checkbox', { name: 'CAD' }));
    expect(address(router)).not.toContain('currencies=');
  });

  it('shows the amount error in the decimal mark and leaves the bound out', async () => {
    const { user } = open('/reports/custom', [...SEED, ...COMMA]);
    expect(await screen.findByText('Amount (ignoring sign)')).toBeInTheDocument();
    const minimum = screen.getByLabelText('Minimum');
    await waitFor(() => {
      expect(minimum).toBeEnabled();
    });
    await user.type(minimum, '1,2,3');
    expect(await screen.findByText('Enter an amount like 12,50.')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Merchant or note keyword')).toBeInTheDocument();
    expect(screen.getByLabelText('Name or note contains')).toBeInTheDocument();
  });

  it('clears all but the period and puts Books back to the top bar Book', async () => {
    scopeOf({ kind: 'one', bookId: 'home' as BookId });
    const { user, router } = open(
      '/reports/custom?period=rp-last-month&books=home,shop&side=income&accounts=default&view=list',
    );
    const [clearAll] = await screen.findAllByRole('button', { name: 'Clear all' });
    if (clearAll === undefined) throw new Error('Clear all is missing');
    await user.click(clearAll);
    await waitFor(() => {
      expect(address(router)).toBe('?period=rp-last-month&books=home&view=list');
    });
  });

  it('only reads behind an Entry editor: a change does nothing', async () => {
    const { router } = open('/reports/custom?period=rp-last-month&view=list');
    await screen.findByRole('heading', { name: 'Report Filters' });
    const before = address(router);
    await act(() => router.navigate('/entries/new', { state: modalState(router.state.location) }));
    await screen.findByRole('dialog', { name: 'New entry' });
    act(() => {
      screen.getAllByRole('radio', { name: 'Income', hidden: true }).at(0)?.click();
    });
    expect(router.state.location.state).toMatchObject({ background: `/reports/custom${before}` });
    expect(window.sessionStorage.getItem(`reports-custom:${router.state.location.key}`)).toBeNull();
  });
});

describe('Report Filters sheet on a phone', () => {
  beforeEach(phone);
  const openSheet = async (path = '/reports/custom', seed = SEED) => {
    const rendered = open(path, seed);
    await rendered.user.click(await screen.findByRole('button', { name: 'Filters' }));
    return { ...rendered, dialog: await screen.findByRole('dialog', { name: 'Report Filters' }) };
  };

  it('is full height with no close button and a bottom button showing the live count', async () => {
    const { user, dialog, container } = await openSheet();
    expect(container.querySelector('aside')).toBeNull();
    expect(dialog).toHaveClass('h-dvh', 'max-h-dvh');
    expect(within(dialog).queryByRole('button', { name: 'Close' })).toBeNull();
    expect(await within(dialog).findByRole('button', { name: 'Show 3 entries' })).toHaveClass(
      'w-full',
    );
    const income = within(dialog).getByRole('radio', { name: 'Income' });
    await waitFor(() => {
      expect(income).toBeEnabled();
    });
    await user.click(income);
    await within(dialog).findByRole('button', { name: 'Show 1 entry' });
    await user.type(within(dialog).getByLabelText('Name or note contains'), 'zzz');
    // The search reaches the read only after the typing pause.
    expect(within(dialog).getByRole('button', { name: 'Show 1 entry' })).toBeInTheDocument();
    const none = await within(dialog).findByRole('button', { name: 'No entries match' });
    expect(none).toHaveAttribute('aria-disabled', 'true');
    expect(none).toHaveClass('aria-disabled:opacity-50');
    await user.click(none);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Report Filters' })).toBeNull();
    });
  });

  it('counts with every Book, and a remembered "with tax" stops narrowing while Tax is off', async () => {
    const remembered = [...SEED, remember({ tax: { kind: 'with' } })];
    const off = await openSheet('/reports/custom', remembered);
    expect(within(off.dialog).queryByRole('radio', { name: 'With tax' })).toBeNull();
    expect(
      await within(off.dialog).findByRole('button', { name: 'Show 3 entries' }),
    ).toBeInTheDocument();
    await off.user.click(within(off.dialog).getByRole('radio', { name: 'Income' }));
    await waitFor(() => {
      expect(address(off.router)).toContain('tax=with');
    });
    off.unmount();
    const on = await openSheet('/reports/custom', [...remembered, TAX_ON]);
    expect(
      await within(on.dialog).findByRole('button', { name: 'Show 1 entry' }),
    ).toBeInTheDocument();
  });

  it('counts the report Books, archived ones included, not the top bar Book', async () => {
    scopeOf({ kind: 'one', bookId: 'home' as BookId });
    const seed = [
      ...SEED,
      ...bookSeed([OLD]),
      OLD_ARCHIVED,
      ...entrySeed([
        dec('ShopSale', '2026-12-10', { bookId: SHOP.id }),
        dec('OldSale', '2026-12-11', { bookId: OLD.id }),
      ]),
    ];
    const { dialog } = await openSheet(
      '/reports/custom?period=rp-this-month&books=business&view=list',
      seed,
    );
    await waitFor(() => {
      expect(
        within(dialog).getByRole('button', { name: /^(Show \d|No entries)/ }),
      ).toHaveAccessibleName('Show 2 entries');
    });
  });

  it('reads the count in the person marks and keeps every control inside 320 px', async () => {
    const { dialog } = await openSheet('/reports/custom', [...SEED, ...COMMA]);
    expect(
      await within(dialog).findByRole('button', { name: 'Show 3 entries' }),
    ).toBeInTheDocument();
    const body = within(dialog).getByRole('button', { name: 'Clear all' }).parentElement;
    expect(body).toHaveClass('overflow-y-auto');
    expect(within(dialog).getByRole('radiogroup', { name: 'Type' })).toHaveClass(
      'max-w-full',
      'flex-wrap',
    );
  });
});
