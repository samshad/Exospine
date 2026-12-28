// @vitest-environment jsdom
import { entrySeed, type testEntry } from '@/db/testing';
import { type CategoryId, type CivilDate, formatDateRange, HOME_BOOK_ID } from '@/domain';
import type { MinorUnits, TaxRate } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { pressEveryWay } from '@/test/press-every-way';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { controlledStart } from './helpers/controlled-start';
import { renderApp } from './helpers/render-app';
import { sale as shopSale, taxSeed } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

type Over = Parameters<typeof testEntry>[0];

/** A Shop sale dated `date`, filed under Groceries, so a Refund. */
const sale = (id: string, date: string, over: Over = {}) =>
  shopSale(id, {
    occurredOn: date as CivilDate,
    categoryId: 'cat-groceries' as CategoryId,
    ...over,
  });
const untaxed = { taxRate: null, taxAmount: null };

const QUARTER_PAGE = '/reports/tax?period=2026-Q3&book=all';
const CUSTOM_PAGE = '/reports/tax?period=2025-11-15_2026-02-14&book=all';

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

const setup = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

function open(path: string, entries = [sale('Sale', '2026-08-10')], historyKey?: string) {
  const rendered = renderApp({
    path,
    seed: taxSeed(...entrySeed(entries)),
    ...(historyKey === undefined ? {} : { historyKey }),
  });
  const query = () => new URLSearchParams(rendered.router.state.location.search);
  return { ...rendered, query, user: setup() };
}

const report = () => screen.findByRole('region', { name: 'Tax Report' });
const tile = async (name: string | RegExp) => within(await report()).findByRole('button', { name });
const tiles = async (group: string) =>
  within(await within(await report()).findByRole('group', { name: group }))
    .getAllByRole('button')
    .map((button) => button.textContent);
const arrow = (name: 'Previous year' | 'Next year') => tile(name);
const shownYear = async (year: number) => {
  expect(await tile(`Full Year ${String(year)}`)).toBeInTheDocument();
};

async function pickRange(user: ReturnType<typeof setup>, from: string, to: string) {
  await user.click(await tile(/^Pick custom date range/));
  const dialog = await screen.findByRole('dialog', { name: 'Date range' });
  fireEvent.change(within(dialog).getByLabelText('From'), { target: { value: from } });
  fireEvent.change(within(dialog).getByLabelText('To'), { target: { value: to } });
  await user.click(within(dialog).getByRole('button', { name: 'Apply' }));
}

describe('the Tax Report period tiles', () => {
  it('offers the four quarters, the twelve months, the full year and custom dates', async () => {
    open(QUARTER_PAGE);
    await tile(/^Q3 2026, Net/);
    expect((await tiles('Quarters')).map((text) => text.slice(0, 7))).toEqual([
      'Q1 2026',
      'Q2 2026',
      'Q3 2026',
      'Q4 2026',
    ]);
    const months = await tiles('Months');
    expect(months).toHaveLength(12);
    expect([months[0], months[11]]).toEqual(['Jan 2026', 'Dec 2026']);
    await shownYear(2026);
    expect(await tile('Pick custom date range')).toHaveAttribute('aria-pressed', 'false');
    expect(await tile(/^Q3 2026/)).toHaveAttribute('aria-pressed', 'true');
  });

  it('writes a tapped month, year or quarter into the address in place, keeping the state', async () => {
    const app = open('/overview');
    await screen.findByRole('heading', { name: 'Your Money Overview' });
    const state = { tabQueries: { 'monthly-ledger': '?month=2026-03' } };
    await act(async () => {
      await app.router.navigate(QUARTER_PAGE, { state });
    });

    await app.user.click(await tile('Feb 2026'));
    await waitFor(() => {
      expect(app.query().get('period')).toBe('2026-02');
    });
    expect(app.query().get('book')).toBe('all');
    expect(app.router.state.historyAction).toBe('REPLACE');
    expect(app.router.state.location.state).toEqual(state);
    expect(await tile('Feb 2026')).toHaveAttribute('aria-pressed', 'true');
    expect(await tile(/^Q3 2026/)).toHaveAttribute('aria-pressed', 'false');

    await app.user.click(await tile('Full Year 2026'));
    await waitFor(() => {
      expect(app.query().get('period')).toBe('2026');
    });
    expect(await tile('Full Year 2026')).toHaveAttribute('aria-pressed', 'true');

    await app.user.click(await tile(/^Q1 2026/));
    await waitFor(() => {
      expect(app.query().get('period')).toBe('2026-Q1');
    });
  });

  it("names a quarter with its net, '2 currencies' or nothing, and counts untaxed business Entries", async () => {
    open(QUARTER_PAGE, [
      sale('Sale', '2026-08-10'),
      sale('Cad', '2026-05-02'),
      sale('Usd', '2026-05-03', { currency: 'USD' as never }),
      sale('Plain', '2026-02-02', untaxed),
      sale('HomeOnly', '2026-11-02', { bookId: HOME_BOOK_ID }),
    ]);
    expect(await tile(/^Q3 2026, Net \D*13\.00( CAD)?$/)).toBeInTheDocument();
    expect(await tile('Q2 2026, 2 currencies')).toBeInTheDocument();
    expect(await tile(/^Q1 2026, Net \D*0\.00( CAD)?$/)).toBeInTheDocument();
    expect(await tile('Q4 2026')).toBeInTheDocument();
  });
});

describe('the opening Tax Period', () => {
  const opened = async (
    path: string,
    entries: ReturnType<typeof sale>[],
  ): Promise<[string | null, string | null]> => {
    const app = open(path, entries);
    await waitFor(() => {
      expect(app.query().get('period')).not.toBeNull();
    });
    return [app.query().get('period'), app.query().get('book')];
  };

  it('is last year when a business Entry there has tax, even at 0%', async () => {
    const zero = { taxRate: 0 as TaxRate, taxAmount: 0 as MinorUnits };
    expect(await opened('/reports/tax', [sale('Zero', '2025-12-31', zero)])).toEqual([
      '2025',
      'all',
    ]);
    expect(await tile('Full Year 2025')).toHaveAttribute('aria-pressed', 'true');
  });

  it("is today's year when last year has no taxed business Entry", async () => {
    const entries = [sale('Plain', '2025-08-10', untaxed), sale('Older', '2024-05-10')];
    expect(await opened('/reports/tax', entries)).toEqual(['2026', 'all']);
  });

  it("takes the top bar's Book, and Home opens on today's year", async () => {
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: HOME_BOOK_ID } });
    });
    expect(await opened('/reports/tax', [sale('Sale', '2025-08-10')])).toEqual(['2026', 'home']);
  });

  it('keeps the Book of the address and works out only the period', async () => {
    expect(await opened('/reports/tax?book=home', [sale('Sale', '2025-08-10')])).toEqual([
      '2026',
      'home',
    ]);
  });

  it('reads an address period it does not offer as none', async () => {
    const app = open('/reports/tax?period=all&book=all');
    await waitFor(() => {
      expect(app.query().get('period')).toBe('2026');
    });
  });
});

describe('the Tax Report years', () => {
  it('moves a chosen quarter, month or year to the new year, back to the first Entry of any Book', async () => {
    const app = open('/reports/tax?period=2026-Q3&book=shop', [
      sale('HomeOld', '2023-04-01', { bookId: HOME_BOOK_ID }),
      sale('ShopOld', '2025-03-01'),
    ]);
    await waitFor(async () => {
      expect(await arrow('Previous year')).not.toHaveAttribute('aria-disabled', 'true');
    });
    expect(await arrow('Next year')).toHaveAttribute('aria-disabled', 'true');
    await pressEveryWay(app.user, await arrow('Next year'));
    expect(app.query().get('period')).toBe('2026-Q3');
    await app.user.click(await arrow('Previous year'));
    await shownYear(2025);
    expect(app.query().get('period')).toBe('2025-Q3');

    await app.user.click(await tile('May 2025'));
    await app.user.click(await arrow('Previous year'));
    await shownYear(2024);
    expect(app.query().get('period')).toBe('2024-05');

    await app.user.click(await tile('Full Year 2024'));
    await app.user.click(await arrow('Previous year'));
    await shownYear(2023);
    expect(app.query().get('period')).toBe('2023');
    expect(await arrow('Previous year')).toHaveAttribute('aria-disabled', 'true');
    await pressEveryWay(app.user, await arrow('Previous year'));
    expect(app.query().get('period')).toBe('2023');
    await app.user.click(await arrow('Next year'));
    await shownYear(2024);
  });

  it('keeps custom dates while the years step, and remembers the stepped year', async () => {
    const app = open('/reports/tax?period=2026-Q3&book=all', [sale('Old', '2024-03-01')], 'k1');
    await pickRange(app.user, '2025-11-15', '2026-02-14');
    await waitFor(() => {
      expect(app.query().get('period')).toBe('2025-11-15_2026-02-14');
    });
    await shownYear(2026);
    expect(await tile(/^Pick custom date range, /)).toHaveAttribute('aria-pressed', 'true');
    await waitFor(async () => {
      expect(await tile(/^Pick custom date range, /)).toHaveFocus();
    });

    await app.user.click(await arrow('Previous year'));
    await shownYear(2025);
    expect(app.query().get('period')).toBe('2025-11-15_2026-02-14');

    // Back to the page from elsewhere.
    await act(async () => {
      await app.router.navigate('/overview');
    });
    await act(async () => {
      await app.router.navigate(-1);
    });
    await shownYear(2025);

    // Reload: the same history entry and tab storage.
    const key = app.router.state.location.key;
    cleanup();
    const again = open(CUSTOM_PAGE, [sale('Old', '2024-03-01')], key);
    await shownYear(2025);

    // Picking another period drops the stepped year.
    await again.user.click(await tile(/^Q2 2025/));
    await pickRange(again.user, '2025-11-15', '2026-02-14');
    await shownYear(2026);
  });

  it('names the chosen custom dates on their button, through Reload, until another tile', async () => {
    const dates = formatDateRange('2025-11-15' as CivilDate, '2026-02-14' as CivilDate);
    const named = `Pick custom date range, ${dates}`;
    const app = open(QUARTER_PAGE, undefined, 'k1');
    await pickRange(app.user, '2025-11-15', '2026-02-14');
    expect(await tile(named)).toHaveTextContent(dates);
    expect(await tile(named)).toHaveAttribute('aria-pressed', 'true');

    const key = app.router.state.location.key;
    cleanup();
    const again = open(CUSTOM_PAGE, undefined, key);
    expect(await tile(named)).toHaveTextContent(dates);

    await again.user.click(await tile('Feb 2026'));
    expect(await tile('Pick custom date range')).not.toHaveTextContent(dates);
  });

  it('drops the stepped year when new custom dates are picked', async () => {
    const app = open(CUSTOM_PAGE, [sale('Old', '2024-03-01')]);
    await waitFor(async () => {
      expect(await arrow('Previous year')).not.toHaveAttribute('aria-disabled', 'true');
    });
    await app.user.click(await arrow('Previous year'));
    await shownYear(2025);
    await pickRange(app.user, '2024-01-01', '2024-01-31');
    await shownYear(2024);
  });

  it('keeps the stepped year through tab taps and Reload', async () => {
    const app = open('/reports/monthly-ledger', [sale('Old', '2024-03-01')], 'k1');
    await screen.findByRole('heading', { name: 'Monthly Notebook Ledger' });
    await app.user.click(screen.getByRole('tab', { name: 'Tax' }));
    await tile(/^Q4 2026/);
    await pickRange(app.user, '2025-11-15', '2026-02-14');
    await shownYear(2026);
    await app.user.click(await arrow('Previous year'));
    await shownYear(2025);

    await app.user.click(screen.getByRole('tab', { name: 'Monthly Ledger' }));
    await screen.findByRole('heading', { name: 'Monthly Notebook Ledger' });
    await app.user.click(screen.getByRole('tab', { name: 'Tax' }));
    await waitFor(() => {
      expect(app.query().get('period')).not.toBeNull();
    });
    // The tab comes back to its own address, with the year stepped to.
    await shownYear(2025);

    const { key, pathname, search } = app.router.state.location;
    cleanup();
    open(`${pathname}${search}`, [sale('Old', '2024-03-01')], key);
    await shownYear(2025);
  });
});

describe('the Tax Report address over time', () => {
  it('does not move after an edit, on Back or on Reload', async () => {
    const controlled = controlledStart(taxSeed());
    const { router } = renderApp({
      path: '/reports/tax',
      historyKey: 'k1',
      start: controlled.start,
    });
    await waitFor(() => {
      expect(router.state.location.search).toBe('?period=2026&book=all');
    });
    expect(await arrow('Previous year')).toHaveAttribute('aria-disabled', 'true');
    // Tax in last year: a fresh opening would now give 2025.
    await controlled.write(entrySeed([sale('Late', '2025-08-10')]));
    await act(async () => {
      await router.navigate('/overview');
    });
    await act(async () => {
      await router.navigate(-1);
    });
    // The year can be stepped back once the screen has read the Late sale.
    await waitFor(async () => {
      expect(await arrow('Previous year')).not.toHaveAttribute('aria-disabled', 'true');
    });
    expect(await tile('Full Year 2026')).toHaveAttribute('aria-pressed', 'true');

    const { key, search } = router.state.location;
    cleanup();
    const again = open(`/reports/tax${search}`, [sale('Late', '2025-08-10')], key);
    expect(await tile('Full Year 2026')).toHaveAttribute('aria-pressed', 'true');
    expect(again.query().get('period')).toBe('2026');
  });

  it('stays on its period over midnight on Dec 31, and the new year can be stepped to', async () => {
    vi.setSystemTime(new Date('2027-01-01T03:58:00Z')); // Dec 31, 23:58 in Halifax
    // With no tax, a report that worked out its period again on January 1 would move to 2027.
    const app = open('/reports/tax', []);
    await waitFor(() => {
      expect(app.query().get('period')).toBe('2026');
    });
    expect(await arrow('Next year')).toHaveAttribute('aria-disabled', 'true');
    act(() => {
      vi.advanceTimersByTime(3 * 60 * 1000);
    });
    await waitFor(async () => {
      expect(await arrow('Next year')).not.toHaveAttribute('aria-disabled', 'true');
    });
    expect(app.query().get('period')).toBe('2026');
    await app.user.click(await arrow('Next year'));
    await shownYear(2027);
    expect(app.query().get('period')).toBe('2027');

    // The control: a fresh opening now does give another period than the screen stayed on.
    cleanup();
    const fresh = open('/reports/tax', []);
    await waitFor(() => {
      expect(fresh.query().get('period')).toBe('2027');
    });
  });

  it('writes nothing while a dialog is open over it', async () => {
    const app = open('/overview');
    await screen.findByRole('heading', { name: 'Your Money Overview' });
    await act(async () => {
      await app.router.navigate(QUARTER_PAGE);
    });
    await tile(/^Q3 2026/);
    await act(async () => {
      await app.router.navigate('/entries/new', { state: modalState(app.router.state.location) });
    });
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(app.router.state.location.pathname).toBe('/entries/new');
    expect(app.router.state.location.search).toBe('');
    expect(screen.getByRole('button', { name: /^Q3 2026/, hidden: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
