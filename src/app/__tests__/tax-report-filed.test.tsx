// @vitest-environment jsdom
import { bookSeed, entrySeed, testBook } from '@/db/testing';
import {
  type AccountId,
  type BookId,
  type CategoryId,
  type CivilDate,
  HOME_BOOK_ID,
  type TaxFiling,
} from '@/domain';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { controlledStart } from './helpers/controlled-start';
import { renderApp } from './helpers/render-app';
import { sale as shopSale, SHOP, taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const CONSULTING = testBook({ id: 'consulting' as BookId, name: 'Consulting', sortOrder: 5 });
const IDLE = testBook({ id: 'idle' as BookId, name: 'Idle', sortOrder: 6 });
const FILINGS_READ = /FROM tax_filings/;
const PERIOD_READ = 'COUNT(*) AS entry_count';
const LOAD_ERROR = 'Could not load the Tax report for this period.';
const LIST_READ = /ORDER BY e\.[\s\S]* LIMIT \?/;
/** The reads of the Books that had tax, which a status and the opening period rest on. */
const TAXED_READ = /AS entry_count[\s\S]*(AND|WHERE) \(*e\.tax_rate IS NOT NULL OR/;
const EVER_READ = /^(?![\s\S]*occurred_on >= \?)[\s\S]*AS entry_count/;

/** A Shop sale dated `date` with 13.00 tax in it. */
const sale = (id: string, date: string, over: Parameters<typeof shopSale>[1] = {}) =>
  shopSale(id, {
    occurredOn: date as CivilDate,
    categoryId: 'cat-groceries' as CategoryId,
    ...over,
  });

const filed = (id: string, from: string, to: string, over: Partial<TaxFiling> = {}) =>
  taxFiling(id, { periodStart: from as CivilDate, periodEnd: to as CivilDate, ...over });
const q3 = (over: Partial<TaxFiling> = {}) => filed('q3', '2026-07-01', '2026-09-30', over);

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

interface Options {
  readonly entries?: ReturnType<typeof sale>[];
  readonly filings?: ReturnType<typeof filed>[];
  readonly books?: (typeof CONSULTING)[];
  readonly fail?: RegExp;
  readonly hold?: RegExp;
}

function open(path: string, options: Options = {}) {
  const { entries = [sale('Sale', '2026-08-10')], filings = [], books = [] } = options;
  const controlled = controlledStart(
    taxSeed(...bookSeed(books), ...filings, ...entrySeed(entries)),
  );
  let release: () => void = () => undefined;
  const until = new Promise<void>((resolve) => {
    release = resolve;
  });
  const hold = (match: RegExp) => {
    controlled.control.holdReads = { match, until };
  };
  if (options.fail !== undefined) controlled.control.failReads = options.fail;
  if (options.hold !== undefined) hold(options.hold);
  const periodReads: string[] = [];
  const rendered = renderApp({
    path,
    start: async () => {
      const result = await controlled.start();
      if (result.kind === 'ready') {
        const { client } = result.database;
        const query = client.query.bind(client);
        client.query = (sql, params) => {
          if (sql.includes(PERIOD_READ)) periodReads.push(sql);
          return query(sql, params);
        };
      }
      return result;
    },
  });
  const resume = async () => {
    controlled.control.holdReads = null;
    await act(async () => {
      release();
      await Promise.resolve();
    });
  };
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const query = () => new URLSearchParams(rendered.router.state.location.search);
  return {
    ...rendered,
    controlled,
    control: controlled.control,
    hold,
    resume,
    user,
    query,
    periodReads,
  };
}

const report = () => screen.findByRole('region', { name: 'Tax Report' });
const tile = async (name: string | RegExp) => within(await report()).findByRole('button', { name });
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
const passMidnight = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(2 * 60_000);
  });
/** The one status line that says the chosen period. */
const line = async () => {
  const lines = within(await report()).getAllByRole('status');
  const found = lines.find((node) => node.classList.contains('sr-only'));
  if (found === undefined) throw new Error('no hidden status line');
  return found;
};
const lineSays = async (text: string) => {
  await waitFor(async () => {
    expect(await line()).toHaveTextContent(new RegExp(`^${text}$`));
  });
};
/** The tiles of the three groups and "Full Year" that read a status, as "label status". */
const statuses = async () => {
  const region = await report();
  return within(region)
    .getAllByRole('button')
    .flatMap((button) => {
      const name = button.getAttribute('aria-label') ?? '';
      const status = /, (Filed|Partly filed)$/.exec(name)?.[1];
      return status === undefined ? [] : [`${name.split(',')[0] ?? ''}: ${status}`];
    });
};
const statusesAre = async (expected: string[]) => {
  await waitFor(async () => {
    expect(await statuses()).toEqual(expected);
  });
};

const PAGE = '/reports/tax?period=2026-Q3&book=all';

describe('the status on the Tax Report tiles', () => {
  it('reads "Filed" on January and "Partly filed" on Q1 and "Full Year" when January is filed', async () => {
    open('/reports/tax?period=2026-01&book=all', {
      entries: [sale('Jan', '2026-01-10'), sale('Feb', '2026-02-10')],
      filings: [filed('jan', '2026-01-01', '2026-01-31')],
    });
    await statusesAre(['Q1 2026: Partly filed', 'Jan 2026: Filed', 'Full Year 2026: Partly filed']);
    await lineSays('Jan 2026, Filed');
    const january = await tile('Jan 2026, Filed');
    expect(january).toHaveTextContent('Filed');
    expect(january).toHaveAttribute('aria-pressed', 'true');
  });

  it('names a quarter tile with its label, net and status', async () => {
    open(PAGE, { filings: [q3()] });
    expect(await tile(/^Q3 2026, Net \D*13\.00( CAD)?, Filed$/)).toHaveTextContent('Filed');
  });

  it('is right in each of the three views with the shop filed and consulting not', async () => {
    const options: Options = {
      books: [CONSULTING],
      entries: [sale('Shop', '2026-08-10'), sale('Con', '2026-08-11', { bookId: CONSULTING.id })],
      filings: [q3({ bookId: SHOP.id })],
    };
    const app = open('/reports/tax?period=2026-Q3&book=shop', options);
    const quarter = (status: string) => tile(new RegExp(`^Q3 2026, Net [^,]+, ${status}$`));
    expect(await quarter('Filed')).toBeInTheDocument();
    await lineSays('Q3 2026, Filed');
    await act(async () => {
      await app.router.navigate('/reports/tax?period=2026-Q3&book=consulting');
    });
    await lineSays('Q3 2026');
    await statusesAre([]);
    await act(async () => {
      await app.router.navigate(PAGE);
    });
    expect(await quarter('Partly filed')).toBeInTheDocument();
    await lineSays('Q3 2026, Partly filed');
  });

  it('is held back by a Book that had its tax in an earlier quarter only', async () => {
    const consulting = { bookId: CONSULTING.id };
    open(PAGE, {
      books: [CONSULTING],
      entries: [sale('Shop', '2026-08-10'), sale('Con', '2026-01-10', consulting)],
      filings: [
        filed('shop', '2026-01-01', '2026-09-30', { bookId: SHOP.id }),
        filed('con', '2026-01-01', '2026-06-30', consulting),
      ],
    });
    await lineSays('Q3 2026, Partly filed');
    expect(await tile(/^Q3 2026, Net [^,]+, Partly filed$/)).toBeInTheDocument();
  });

  it('counts tax from the month of custom dates that lies before them', async () => {
    open('/reports/tax?period=2026-08-10_2026-08-20&book=all', {
      books: [CONSULTING],
      entries: [sale('Shop', '2026-08-12'), sale('Con', '2026-08-05', { bookId: CONSULTING.id })],
      filings: [filed('shop', '2026-08-10', '2026-08-20', { bookId: SHOP.id })],
    });
    await lineSays('.*, Partly filed');
  });

  it('leaves tax after the last day of custom dates out', async () => {
    open('/reports/tax?period=2026-08-01_2026-08-15&book=all', {
      books: [CONSULTING],
      entries: [sale('Shop', '2026-08-12'), sale('Con', '2026-08-20', { bookId: CONSULTING.id })],
      filings: [filed('shop', '2026-08-01', '2026-08-15', { bookId: SHOP.id })],
    });
    await lineSays('.*, Filed');
  });

  it('is not held back by an unused Book', async () => {
    open(PAGE, { books: [IDLE], filings: [q3({ bookId: SHOP.id })] });
    expect(await tile(/^Q3 2026, Net [^,]+, Filed$/)).toBeInTheDocument();
  });

  it('reads "Partly filed" for a filing that lies across a period', async () => {
    open(PAGE, { filings: [filed('across', '2026-03-15', '2026-04-15')] });
    await statusesAre([
      'Q1 2026: Partly filed',
      'Q2 2026: Partly filed',
      'Mar 2026: Partly filed',
      'Apr 2026: Partly filed',
      'Full Year 2026: Partly filed',
    ]);
  });

  it('shows no status with Home in view, and the hidden line is the period alone', async () => {
    open('/reports/tax?period=2026-Q3&book=home', { filings: [q3()] });
    await lineSays('Q3 2026');
    await statusesAre([]);
    const month = await tile('Aug 2026');
    expect(month.querySelectorAll('span')).toHaveLength(1);
  });

  it('keeps the room of the status on the tiles, but not on custom dates', async () => {
    open(PAGE);
    const month = await tile('Aug 2026');
    expect(month.querySelectorAll('span')).toHaveLength(2);
    expect((await tile('Full Year 2026')).querySelectorAll('span')).toHaveLength(2);
    expect((await tile('Pick custom date range')).querySelectorAll('span')).toHaveLength(1);
  });

  it('keeps the room of the status while the filings are read', async () => {
    open(PAGE, { hold: FILINGS_READ });
    expect((await tile(/^Q1 2026/)).querySelectorAll('span')).toHaveLength(3);
    expect((await tile('Aug 2026')).querySelectorAll('span')).toHaveLength(2);
    expect((await tile('Full Year 2026')).querySelectorAll('span')).toHaveLength(2);
  });

  it('rests custom dates of another year than the tiles on their own read', async () => {
    open('/reports/tax?period=2025-11-15_2026-02-14&book=all', {
      books: [CONSULTING],
      entries: [sale('Shop', '2025-11-20'), sale('Con', '2025-11-21', { bookId: CONSULTING.id })],
      filings: [filed('custom', '2025-11-15', '2026-02-14', { bookId: SHOP.id })],
    });
    await lineSays('Nov 15, 2025 – Feb 14, 2026, Partly filed');
  });

  it('is changed by no filter of the panel', async () => {
    // On another Account, so the Account filter takes all of consulting out of the figures.
    const consultingElsewhere = { bookId: CONSULTING.id, accountId: 'acc-cash' as AccountId };
    const app = open(PAGE, {
      books: [CONSULTING],
      entries: [sale('Shop', '2026-08-10'), sale('Con', '2026-08-11', consultingElsewhere)],
      filings: [q3({ bookId: SHOP.id })],
    });
    await lineSays('Q3 2026, Partly filed');
    await app.user.click(await tile('Filters'));
    const panel = await screen.findByRole('dialog', { name: 'Filters' });
    await app.user.click(await within(panel).findByRole('checkbox', { name: 'Business Chequing' }));
    await app.user.click(within(panel).getByRole('button', { name: 'Apply' }));
    await waitFor(async () => {
      expect(within(await report()).getByText('1 extra filter on')).toBeInTheDocument();
    });
    await settle();
    // Consulting's Entry is filtered away, but its tax still holds "Filed" back.
    expect(await tile(/^Q3 2026, Net [^,]+, Partly filed$/)).toBeInTheDocument();
    await lineSays('Q3 2026, Partly filed');
    // A tile that is not the chosen period rests on the year's own read.
    expect(await tile('Aug 2026, Partly filed')).toBeInTheDocument();
  });

  it('gives custom dates that are a whole quarter its name in the hidden line', async () => {
    open('/reports/tax?period=2026-01-01_2026-03-31&book=all', {
      entries: [sale('Jan', '2026-01-10')],
      filings: [filed('q1', '2026-01-01', '2026-03-31')],
    });
    await lineSays('Q1 2026, Filed');
    const custom = await tile(/^Pick custom date range, /);
    expect(custom.getAttribute('aria-label')).not.toContain('Filed');
    expect(custom.querySelectorAll('span')).toHaveLength(2);
  });
});

describe('the hidden status line', () => {
  it('stays the same element through a tap and a change of Book, empty while the filings are read', async () => {
    const app = open(PAGE, { filings: [q3()], hold: FILINGS_READ });
    await tile(/^Q3 2026/);
    await settle();
    const held = await line();
    expect(held).toBeEmptyDOMElement();
    await statusesAre([]);
    await app.resume();
    await lineSays('Q3 2026, Filed');
    expect(await line()).toBe(held);

    await app.user.click(await tile('Feb 2026'));
    await lineSays('Feb 2026');
    expect(await line()).toBe(held);

    await app.user.click(await tile('Aug 2026, Filed'));
    await lineSays('Aug 2026, Filed');
    await app.user.click(await within(await report()).findByRole('radio', { name: 'Home' }));
    await lineSays('Aug 2026');
    expect(await line()).toBe(held);
  });

  it('says no status until the whole page is read, the Entry list too', async () => {
    const app = open(PAGE, { filings: [q3()], hold: LIST_READ });
    await tile(/^Q3 2026/);
    await settle();
    expect(await line()).toBeEmptyDOMElement();
    await statusesAre([]);
    await app.resume();
    await lineSays('Q3 2026, Filed');
  });
});

describe('the reads of the filings', () => {
  it('shows the report error when they fail, keeps the tiles, and Retry brings the statuses', async () => {
    const app = open(PAGE, { filings: [q3()], fail: FILINGS_READ });
    expect(await within(await report()).findByText(LOAD_ERROR)).toBeInTheDocument();
    expect(await tile(/^Q3 2026/)).toHaveAttribute('aria-pressed', 'true');
    await statusesAre([]);
    expect(await line()).toBeEmptyDOMElement();
    app.control.failReads = null;
    await app.user.click(within(await report()).getByRole('button', { name: 'Retry' }));
    await lineSays('Q3 2026, Filed');
    expect(within(await report()).queryByText(LOAD_ERROR)).toBeNull();
  });

  it('shows the report error and no status when the reads of the taxed Books fail', async () => {
    const app = open(PAGE, { filings: [q3()], fail: TAXED_READ });
    expect(await within(await report()).findByText(LOAD_ERROR)).toBeInTheDocument();
    await statusesAre([]);
    expect(await line()).toBeEmptyDOMElement();
    app.control.failReads = null;
    await app.user.click(within(await report()).getByRole('button', { name: 'Retry' }));
    await lineSays('Q3 2026, Filed');
  });

  it('makes the year of an older filing reachable', async () => {
    const app = open(PAGE, { filings: [filed('old', '2024-07-01', '2024-09-30')] });
    await waitFor(async () => {
      expect(await tile('Previous year')).not.toHaveAttribute('aria-disabled', 'true');
    });
    await app.user.click(await tile('Previous year'));
    await app.user.click(await tile('Previous year'));
    expect(await tile(/^Q3 2024, .*Filed$|^Q3 2024, Filed$/)).toBeInTheDocument();
    expect(await tile('Previous year')).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('the period the report opens on, with filings', () => {
  const opened = async (app: ReturnType<typeof open>) => {
    await waitFor(() => {
      expect(app.query().get('period')).not.toBeNull();
    });
    return [app.query().get('period'), app.query().get('book')];
  };

  it('is the one after the filed quarter, and keeps the Book', async () => {
    const app = open('/reports/tax', { filings: [q3()] });
    expect(await opened(app)).toEqual(['2026-Q4', 'all']);
  });

  it('writes nothing while the filings are read', async () => {
    const app = open('/reports/tax', { filings: [q3()], hold: FILINGS_READ });
    await report();
    await settle();
    expect(app.router.state.location.search).toBe('');
    await app.resume();
    expect(await opened(app)).toEqual(['2026-Q4', 'all']);
  });

  it.each([['of all time', EVER_READ]])(
    'writes nothing while the tax %s is read',
    async (_, match) => {
      const app = open('/reports/tax', { filings: [q3()], hold: match });
      await report();
      await settle();
      expect(app.router.state.location.search).toBe('');
      await app.resume();
      expect(await opened(app)).toEqual(['2026-Q4', 'all']);
    },
  );

  it('waits for filings that are being read again', async () => {
    const app = open('/reports/tax');
    expect(await opened(app)).toEqual(['2026-Q3', 'all']);
    await act(async () => {
      await app.router.navigate('/overview');
    });
    await app.controlled.write([q3()]);
    app.hold(FILINGS_READ);
    await act(async () => {
      await app.router.navigate('/reports/tax');
    });
    await report();
    await settle();
    expect(app.router.state.location.search).toBe('');
    await app.resume();
    expect(await opened(app)).toEqual(['2026-Q4', 'all']);
  });

  it('counts a Book with old tax only, from every Entry ever', async () => {
    const app = open('/reports/tax', {
      books: [CONSULTING],
      entries: [sale('Old', '2026-02-10', { bookId: CONSULTING.id })],
      filings: [filed('dec', '2026-12-01', '2026-12-31', { bookId: SHOP.id })],
    });
    expect(await opened(app)).toEqual(['2026-Q4', 'all']);
  });

  it('reads one thing of all time, the tax, when the address names a period', async () => {
    const app = open(PAGE, { filings: [q3()] });
    await lineSays('Q3 2026, Filed');
    await settle();
    expect(app.periodReads.length).toBeGreaterThan(0);
    const [allTime, ...others] = app.periodReads.filter(
      (sql) => !sql.includes('e.occurred_on >= ?'),
    );
    expect(others).toEqual([]);
    expect(allTime).toMatch(TAXED_READ);
  });

  it('shows the report error when the filings fail with no period, then Retry opens', async () => {
    const app = open('/reports/tax', { filings: [q3()], fail: FILINGS_READ });
    expect(await within(await report()).findByText(LOAD_ERROR)).toBeInTheDocument();
    await settle();
    expect(app.router.state.location.search).toBe('');
    app.control.failReads = null;
    await app.user.click(within(await report()).getByRole('button', { name: 'Retry' }));
    expect(await opened(app)).toEqual(['2026-Q4', 'all']);
  });

  it('is worked out from the new day when midnight passes before the filings are read', async () => {
    vi.setSystemTime(new Date('2026-12-31T23:59:00-04:00'));
    const app = open('/reports/tax', {
      filings: [q3(), filed('q4', '2026-10-01', '2026-12-31')],
      hold: FILINGS_READ,
    });
    await report();
    await passMidnight();
    await app.resume();
    expect(await opened(app)).toEqual(['2027-Q1', 'all']);
  });

  it('leaves a period in the address as it is after midnight', async () => {
    vi.setSystemTime(new Date('2026-12-31T23:59:00-04:00'));
    const app = open('/reports/tax?period=2026-Q4&book=all', {
      filings: [filed('q4', '2026-10-01', '2026-12-31')],
    });
    await lineSays('Q4 2026, Filed');
    await passMidnight();
    await settle();
    expect(app.query().get('period')).toBe('2026-Q4');
    await lineSays('Q4 2026, Filed');
  });

  it('opens on a filed Q4 on December 31 and stays there after midnight', async () => {
    vi.setSystemTime(new Date('2026-12-31T23:59:00-04:00'));
    const app = open('/reports/tax', {
      filings: [q3(), filed('q4', '2026-10-01', '2026-12-31')],
    });
    expect(await opened(app)).toEqual(['2026-Q4', 'all']);
    await passMidnight();
    await settle();
    expect(app.query().get('period')).toBe('2026-Q4');
    await lineSays('Q4 2026, Filed');
  });

  it('opens on the top bar Home with no status', async () => {
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: HOME_BOOK_ID } });
    });
    const app = open('/reports/tax', { filings: [q3()] });
    expect(await opened(app)).toEqual(['2026-Q4', 'home']);
    await lineSays('Q4 2026');
  });
});
