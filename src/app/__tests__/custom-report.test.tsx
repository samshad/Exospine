import { bookSeed, testBook } from '@/db/testing';
import {
  CUSTOM_REPORT_STATE_VERSION,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type BookId,
  type BookScope,
} from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { act, screen, waitFor, within } from '@testing-library/react';
import { mockMediaWidth } from '@/test/mock-media-width';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', kind: 'business', sortOrder: 1 });
const SEED = [...ONBOARDED, ...bookSeed([SHOP])];
const scopeOf = (scope: BookScope) => {
  act(() => {
    useBookScopeStore.setState({ scope });
  });
};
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
const FULL =
  '?period=rp-this-month&books=home,business&accounts=default&categories=groceries&subs=milk&not=1&nosub=1&side=expense&tax=rate&currencies=CAD&view=list';
const TYPED = { search: 'milk', minAmount: '5', maxAmount: '9', rateText: '13' };
/** The same once the page has written it: the bounds have the marks they are typed in (ADR 0047). */
const WRITTEN = { ...TYPED, typedMarks: { thousands: ',', decimal: '.' } };
/** An unsaved report's session also keeps the view settings it started with. */
const WITH_VIEW = { ...WRITTEN, view: DEFAULT_VIEW_SETTINGS };

beforeEach(() => {
  startSummaryDay();
  mockMediaWidth(1280);
});
afterEach(() => {
  endSummaryDay();
});

function headerOf(title: HTMLElement): HTMLElement {
  const header = title.closest('header');
  if (header === null) throw new Error('The page header is missing');
  return header;
}
const open = (path = '/reports/custom', seed = SEED) => openSummary(path, seed);
// The selector shows in the view bar and again in the Filters panel's Timeline group; the view bar's is first.
const periodButton = async (name: string) => {
  const [first] = await screen.findAllByRole('button', { name: `Period: ${name}` });
  if (first === undefined) throw new Error('The period selector is missing');
  return first;
};
const search = (router: { state: { location: { search: string } } }) =>
  decodeURIComponent(router.state.location.search);

describe('Custom Report page', () => {
  it('opens from the hub button after Summary, and Back returns to the hub', async () => {
    const { user, router } = open('/reports');
    const links = within(headerOf(await screen.findByRole('heading', { name: 'Reports' })))
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(links).toEqual(['Summary', 'Custom Report']);
    await user.click(screen.getByRole('link', { name: 'Custom Report' }));
    const title = await screen.findByRole('heading', { name: 'Custom Report' });
    expect(router.state.location.pathname).toBe('/reports/custom');
    const header = headerOf(title);
    expect(within(header).getByText('Reports')).toBeInTheDocument();
    expect(within(header).getByRole('button', { name: 'CSV' })).toBeInTheDocument();
    expect(within(header).getByRole('button', { name: 'Filters' })).toBeInTheDocument();
    await user.click(within(header).getByRole('link', { name: 'Back' }));
    expect(await screen.findByRole('tablist', { name: 'Reports' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/reports/monthly-ledger');
  });

  it('starts this month, as a List, with nothing remembered', async () => {
    const { router } = open();
    expect(await periodButton('This month')).toBeInTheDocument();
    await waitFor(() => {
      expect(search(router)).toBe('?period=rp-this-month&view=list');
    });
  });

  it('starts from the top bar Book: one, all, and all except Home', async () => {
    const cases: [BookScope, string][] = [
      [{ kind: 'one', bookId: 'home' as BookId }, '&books=home'],
      [{ kind: 'all' }, ''],
      [{ kind: 'all-except', bookId: 'home' as BookId }, '&books=business'],
    ];
    for (const [scope, books] of cases) {
      scopeOf(scope);
      const { router, unmount } = open();
      await periodButton('This month');
      await waitFor(() => {
        expect(search(router)).toBe(`?period=rp-this-month${books}&view=list`);
      });
      unmount();
    }
  });

  it('starts from a named Business Book when the top bar picks one of several', async () => {
    const studio = testBook({
      id: 'studio' as BookId,
      name: 'Design Studio',
      kind: 'business',
      sortOrder: 2,
    });
    scopeOf({ kind: 'one', bookId: SHOP.id });
    const { router } = open('/reports/custom', [...SEED, ...bookSeed([studio])]);
    await periodButton('This month');
    await waitFor(() => {
      expect(search(router)).toBe('?period=rp-this-month&books=shop&view=list');
    });
  });

  it('keeps the Book picks when the top bar Book changes while it is open', async () => {
    scopeOf({ kind: 'one', bookId: 'home' as BookId });
    const { router } = open();
    await waitFor(() => {
      expect(search(router)).toContain('books=home');
    });
    // The Book chip can say Home before the page has redrawn from the address it wrote. A top bar
    // Book picked in that gap comes after the start, so it must not change the report either.
    await screen.findByRole('button', { name: 'Filter: Home. Open filters' });
    scopeOf({ kind: 'all' });
    await periodButton('This month');
    expect(
      await screen.findByRole('button', { name: 'Filter: Home. Open filters' }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(search(router)).toContain('books=home');
    });
  });

  it('starts on the new top bar Book when left and opened again', async () => {
    scopeOf({ kind: 'one', bookId: 'home' as BookId });
    const { router } = open();
    await waitFor(() => {
      expect(search(router)).toContain('books=home');
    });
    await act(() => router.navigate('/reports'));
    scopeOf({ kind: 'all-except', bookId: 'home' as BookId });
    await act(() => router.navigate('/reports/custom'));
    await periodButton('This month');
    await waitFor(() => {
      expect(search(router)).toBe('?period=rp-this-month&books=business&view=list');
    });
  });

  it('starts from the remembered report with its Books from the top bar (D14)', async () => {
    scopeOf({ kind: 'all' });
    const { router } = open('/reports/custom', [
      ...SEED,
      remember({
        period: { kind: 'rolling', preset: 'last-month' },
        books: ['home'],
        side: 'income',
        search: 'milk',
        minAmount: '5',
      }),
    ]);
    expect(await periodButton('Last month')).toBeInTheDocument();
    await waitFor(() => {
      expect(search(router)).toBe('?period=rp-last-month&side=income&view=list');
    });
    const key = router.state.location.key;
    await waitFor(() => {
      expect(JSON.parse(window.sessionStorage.getItem(`reports-custom:${key}`) ?? '{}')).toEqual({
        search: 'milk',
        minAmount: '5',
        maxAmount: '',
        rateText: '',
        typedMarks: { thousands: ',', decimal: '.' },
        view: DEFAULT_VIEW_SETTINGS,
      });
    });
  });

  it('writes every choice to the address, the typed parts to the tab session and the Device', async () => {
    window.sessionStorage.setItem('reports-custom:k1', JSON.stringify(TYPED));
    const { user, router } = open(`/reports/custom${FULL}`);
    await user.click(await periodButton('This month'));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Last month' }));
    await waitFor(() => {
      expect(search(router)).toBe(FULL.replace('rp-this-month', 'rp-last-month'));
    });
    expect(search(router)).not.toMatch(/milk=|search|min|max|13/);
    const saved = window.sessionStorage.getItem(`reports-custom:${router.state.location.key}`);
    expect(JSON.parse(saved ?? '{}')).toEqual(WRITTEN);
    // A new report starts from what the last one held, search and rate included.
    await act(() => router.navigate('/reports'));
    await act(() => router.navigate('/reports/custom'));
    await periodButton('Last month');
    await waitFor(() => {
      expect(search(router)).toBe(
        '?period=rp-last-month&accounts=default&categories=groceries&subs=milk&not=1&nosub=1&side=expense&tax=rate&currencies=CAD&view=list',
      );
    });
    const again = window.sessionStorage.getItem(`reports-custom:${router.state.location.key}`);
    expect(JSON.parse(again ?? '{}')).toEqual(WITH_VIEW);
  });

  it('keeps the typed parts through Reload (same history entry)', async () => {
    window.sessionStorage.setItem('reports-custom:k1', JSON.stringify(TYPED));
    const { user, router } = open(`/reports/custom${FULL}`);
    await user.click(await periodButton('This month'));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Today' }));
    await waitFor(() => {
      expect(search(router)).toContain('period=rp-today');
    });
    const saved = window.sessionStorage.getItem(`reports-custom:${router.state.location.key}`);
    expect(JSON.parse(saved ?? '{}')).toEqual(WRITTEN);
  });

  it('only reads behind an Entry editor: no address, session or Device write', async () => {
    const { router } = open('/reports/custom?period=rp-last-month');
    await periodButton('Last month');
    const before = search(router);
    await act(() => router.navigate('/entries/new', { state: modalState(router.state.location) }));
    await screen.findByRole('dialog', { name: 'New entry' });
    expect(
      screen.getAllByRole('button', { name: 'Period: Last month', hidden: true }),
    ).not.toHaveLength(0);
    expect(router.state.location.state).toMatchObject({ background: `/reports/custom${before}` });
    expect(window.sessionStorage.getItem(`reports-custom:${router.state.location.key}`)).toBeNull();
  });

  it('does not start a new report behind an Entry editor (no period in the address)', async () => {
    const { router } = open('/reports', [...SEED, remember({ search: 'milk' })]);
    await screen.findByRole('tablist', { name: 'Reports' });
    const background = { pathname: '/reports/custom', search: '', key: 'bg1' };
    await act(() => router.navigate('/entries/new', { state: modalState(background) }));
    await screen.findByRole('dialog', { name: 'New entry' });
    expect(
      await screen.findAllByRole('button', { name: 'Period: This month', hidden: true }),
    ).not.toHaveLength(0);
    expect(router.state.location.pathname).toBe('/entries/new');
    expect(router.state.location.search).toBe('');
    expect(window.sessionStorage.getItem('reports-custom:bg1')).toBeNull();
  });

  it('shows the Filters panel beside the results, open first, and remembers the switch', async () => {
    const { user, router, container } = open();
    const filters = await screen.findByRole('button', { name: 'Filters' });
    expect(filters).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('aside')).not.toBeNull();
    await user.click(filters);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Filters' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
    });
    expect(container.querySelector('aside')).toBeNull();
    await act(() => router.navigate('/reports'));
    await act(() => router.navigate('/reports/custom'));
    expect(await screen.findByRole('button', { name: 'Filters' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('keeps the header and the view-bar selector inside 320 px, with no side panel', async () => {
    mockMediaWidth(320);
    const { container } = open('/reports/custom?period=2001-01-01_2026-12-14&view=list');
    const trigger = await periodButton('Jan 1, 2001 – Dec 14, 2026');
    expect(container.querySelector('aside')).toBeNull();
    expect(trigger).toHaveClass('whitespace-normal', 'min-w-0');
    expect(trigger.parentElement).toHaveClass('flex-wrap');
    // R1 reversed: below 640 px "CSV" lives in "More", not in the header row.
    expect(screen.queryByRole('button', { name: 'CSV' })).toBeNull();
    const actions = screen.getByRole('button', { name: 'Filters' }).parentElement;
    expect(actions).toHaveClass('flex-wrap', 'max-[359px]:w-full', 'max-[359px]:flex-col');
  });
});
