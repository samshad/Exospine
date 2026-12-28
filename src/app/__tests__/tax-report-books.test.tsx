// @vitest-environment jsdom
import { bookSeed, entrySeed, testBook } from '@/db/testing';
import {
  type BookId,
  type BookScope,
  type CategoryId,
  type CivilDate,
  HOME_BOOK_ID,
  type MinorUnits,
} from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED } from './helpers/render-app';
import { renderApp } from './helpers/render-app';
import { sale as shopSale, SHOP, TAX_ON, taxSeed } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const FARM = testBook({ id: 'farm' as BookId, name: 'Gamma Farm', sortOrder: 2 });
const archive = (id: string) => ({
  sql: 'UPDATE books SET is_archived = 1 WHERE id = ?',
  params: [id],
});
/** A Business Book archived after it was made. */
const ARCHIVED = [
  ...bookSeed([testBook({ id: 'old' as BookId, name: 'Old Shop' })]),
  archive('old'),
];
const HOME: BookScope = { kind: 'one', bookId: HOME_BOOK_ID };

/** A Posted sale with `tax` minor units of tax in it, in `bookId`: untitled, a Groceries Refund. */
const sale = (bookId: BookId, tax: number) =>
  shopSale(`${bookId}-${String(tax)}-2026-08-10`, {
    title: '',
    bookId,
    categoryId: 'cat-groceries' as CategoryId,
    amount: 100000 as MinorUnits,
    taxAmount: tax as MinorUnits,
  });

const PAGE = '/reports/tax?period=2026-Q3';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

const viewing = (scope: BookScope) => {
  act(() => {
    useBookScopeStore.setState({ scope });
  });
};

const TWO_BOOKS = [
  ...taxSeed(...bookSeed([FARM])),
  ...entrySeed([sale(SHOP.id, 1300), sale(FARM.id, 2600), sale(HOME_BOOK_ID, 500)]),
];
/** Tax on and a Business Book that is archived, the only one there is. */
const ONLY_ARCHIVED = [...ONBOARDED, TAX_ON, ...ARCHIVED];
const NO_BUSINESS = [...ONBOARDED, TAX_ON];

async function open(path: string, seed: Parameters<typeof controlledStart>[0]) {
  const controlled = controlledStart(seed);
  const rendered = renderApp({ path: '/overview', start: controlled.start });
  await screen.findByRole('heading', { name: 'Your Money Overview' });
  await act(async () => {
    await rendered.router.navigate(path, { state: { tabQueries: {} } });
  });
  const query = () => new URLSearchParams(rendered.router.state.location.search);
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  return { ...rendered, controlled, query, user };
}

/** Shop archived on another Device: the stored row changes and the app is looked at again. */
async function archiveElsewhere(app: Awaited<ReturnType<typeof open>>) {
  await app.controlled.write([archive('shop')]);
  await act(async () => {
    window.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
  });
}

const report = () => screen.findByRole('region', { name: 'Tax Report' });
const switchIn = async () => within(await report()).findByRole('radiogroup', { name: 'Book' });
const radio = async (name: string) => within(await switchIn()).findByRole('radio', { name });
const q3 = async (net: string) =>
  within(await report()).findByRole('button', {
    name: new RegExp(`^Q3 2026, Net \\D*${net.replace('.', '\\.')}( CAD)?$`),
  });
const settled = async (app: Awaited<ReturnType<typeof open>>, book: string) => {
  await waitFor(() => {
    expect(app.query().get('book')).toBe(book);
  });
};
const noSwitch = async () => {
  await within(await report()).findByRole('group', { name: 'Quarters' });
  expect(within(await report()).queryByRole('radiogroup')).toBeNull();
};

describe('the Tax Report Book dropdown', () => {
  it("starts from the top bar's Book and changes only this report", async () => {
    viewing(HOME);
    const app = await open(PAGE, TWO_BOOKS);
    await settled(app, 'home');
    expect(await radio('Home')).toBeChecked();

    await app.user.click(await radio('All Books'));
    await settled(app, 'all');
    expect(app.query().get('period')).toBe('2026-Q3');
    expect(app.router.state.historyAction).toBe('REPLACE');
    expect(app.router.state.location.state).toEqual({ tabQueries: {} });
    expect(useBookScopeStore.getState().scope).toEqual(HOME);

    viewing({ kind: 'one', bookId: FARM.id });
    expect(await radio('All Books')).toBeChecked();
    expect(app.query().get('book')).toBe('all');
  });

  it('offers All, Home, all business Books and each active one, with no Unassigned', async () => {
    const app = await open(PAGE, [...TWO_BOOKS, ...ARCHIVED]);
    await settled(app, 'all');
    const group = await switchIn();
    expect(
      within(group)
        .getAllByRole('radio')
        .map((r) => r.textContent),
    ).toEqual(['All Books', 'Home', 'Business']);
    await app.user.click(await radio('Business'));
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitemradio')
        .map((item) => item.textContent),
    ).toEqual(['All business Books', 'Shop', 'Gamma Farm']);
    await app.user.click(within(menu).getByRole('menuitemradio', { name: 'Gamma Farm' }));
    await settled(app, 'farm');
  });

  it("sums each quarter's net over the chosen Books only", async () => {
    const app = await open(PAGE, TWO_BOOKS);
    // All: Home never counts towards a net.
    expect(await q3('39.00')).toBeInTheDocument();
    await app.user.click(await radio('Business'));
    await app.user.click(await screen.findByRole('menuitemradio', { name: 'Shop' }));
    expect(await q3('13.00')).toBeInTheDocument();
    await app.user.click(await radio('Shop'));
    await app.user.click(await screen.findByRole('menuitemradio', { name: 'All business Books' }));
    await settled(app, 'business');
    expect(await q3('39.00')).toBeInTheDocument();
    await app.user.click(await radio('Home'));
    await settled(app, 'home');
    await within(await report()).findByRole('button', { name: 'Q3 2026' });
  });

  it('wraps a long Book name', async () => {
    const long = testBook({ id: 'long' as BookId, name: 'L'.repeat(120), sortOrder: 2 });
    const app = await open(`${PAGE}&book=long`, taxSeed(...bookSeed([long])));
    await settled(app, 'long');
    const group = await switchIn();
    // The Book name goes to its own row and breaks there, so "All Books" and "Home" stay whole.
    expect(group).toHaveClass('max-w-full', 'flex-wrap');
    for (const part of within(group).getAllByRole('radio')) {
      expect(part).toHaveClass('min-w-0', 'flex-auto', 'wrap-anywhere');
    }
  });

  it('shows no dropdown with only Home, and uses Home', async () => {
    const app = await open(PAGE, NO_BUSINESS);
    await settled(app, 'home');
    await noSwitch();
  });

  it('shows no dropdown with only archived business Books, and uses all business Books', async () => {
    viewing(HOME);
    const app = await open(PAGE, ONLY_ARCHIVED);
    await settled(app, 'business');
    await noSwitch();
  });
});

describe('a Book in the address that the report cannot show', () => {
  const corrected = async (
    seed: Parameters<typeof controlledStart>[0],
    book: string,
    becomes: string,
  ) => {
    const app = await open(`${PAGE}&book=${book}`, seed);
    await settled(app, becomes);
    expect(app.query().get('period')).toBe('2026-Q3');
    expect(app.router.state.historyAction).toBe('REPLACE');
    expect(app.router.state.location.state).toEqual({ tabQueries: {} });
    return app;
  };

  it("takes the top bar's Book for one that is gone", async () => {
    viewing(HOME);
    await corrected(TWO_BOOKS, 'gone', 'home');
  });

  it('corrects an archived Book', async () => {
    await corrected([...TWO_BOOKS, ...ARCHIVED], 'old', 'all');
  });

  it('corrects a Book the dropdown does not offer', async () => {
    await corrected(taxSeed(), 'shop', 'all');
  });

  it('uses all business Books for Home or All when they are all archived', async () => {
    await corrected(ONLY_ARCHIVED, 'home', 'business');
    cleanup();
    await corrected(ONLY_ARCHIVED, 'all', 'business');
  });

  it('uses Home for business Books when there is none', async () => {
    await corrected(NO_BUSINESS, 'business', 'home');
  });

  it('corrects itself when the last active Book is archived while its address is open', async () => {
    viewing(HOME);
    const app = await open(`${PAGE}&book=home`, taxSeed());
    await radio('Home');
    await archiveElsewhere(app);
    await settled(app, 'business');
    expect(app.query().get('period')).toBe('2026-Q3');
    await noSwitch();
  });

  it('waits for a dialog over it to close before it corrects', async () => {
    viewing(HOME);
    const app = await open(`${PAGE}&book=home`, taxSeed());
    await radio('Home');
    const behind = app.router.state.location;
    await act(async () => {
      await app.router.navigate('/entries/new', { state: modalState(behind) });
    });
    await screen.findByRole('dialog');
    await archiveElsewhere(app);
    await waitFor(() => {
      const behindDialog = screen.getByRole('region', { name: 'Tax Report', hidden: true });
      expect(within(behindDialog).queryByRole('radiogroup', { hidden: true })).toBeNull();
    });
    expect(app.router.state.location.pathname).toBe('/entries/new');
    expect(app.router.state.location.search).toBe('');
    await act(async () => {
      await app.router.navigate(-1);
    });
    await settled(app, 'business');
  });
});

describe('the Book and the opening Tax Period', () => {
  it('opens on last year when the chosen Book has tax in it', async () => {
    const lastYear = { ...sale(FARM.id, 2600), occurredOn: '2025-08-10' as CivilDate };
    const seed = [...taxSeed(...bookSeed([FARM])), ...entrySeed([lastYear])];
    const shop = await open('/reports/tax?book=shop', seed);
    await waitFor(() => {
      expect(shop.query().get('period')).toBe('2026');
    });
    cleanup();
    const farm = await open('/reports/tax?book=farm', seed);
    await waitFor(() => {
      expect(farm.query().get('period')).toBe('2025');
    });
  });
});
