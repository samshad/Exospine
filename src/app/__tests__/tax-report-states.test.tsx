// @vitest-environment jsdom
import { entrySeed, type testEntry } from '@/db/testing';
import { type CivilDate, HOME_BOOK_ID } from '@/domain';
import type { CategoryId } from '@/domain';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { renderApp } from './helpers/render-app';
import { sale as shopSale, taxSeed } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

/** A Shop sale dated `date`, filed under Groceries, so a Refund. */
const sale = (id: string, date: string, over: Parameters<typeof testEntry>[0] = {}) =>
  shopSale(id, {
    occurredOn: date as CivilDate,
    categoryId: 'cat-groceries' as CategoryId,
    ...over,
  });

const PAGE = '/reports/tax?period=2026-Q3&book=all';
const CUSTOM_PAGE = '/reports/tax?period=2025-11-15_2026-02-14&book=all';
const LOAD_ERROR = 'Could not load the Tax report for this period.';
const PERIOD_READ = /COUNT\(\*\) AS entry_count/;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Opens `path` over a database whose reads can be made to fail or wait from the start. */
function open(
  path: string,
  faults: { fail?: RegExp; hold?: RegExp } = {},
  entries = [sale('Sale', '2026-08-10')],
) {
  const controlled = controlledStart(taxSeed(...entrySeed(entries)));
  let release: () => void = () => undefined;
  const until = new Promise<void>((resolve) => {
    release = resolve;
  });
  const hold = (match: RegExp) => {
    controlled.control.holdReads = { match, until };
  };
  if (faults.fail !== undefined) controlled.control.failReads = faults.fail;
  if (faults.hold !== undefined) hold(faults.hold);
  const rendered = renderApp({ path, start: controlled.start });
  const resume = async () => {
    controlled.control.holdReads = null;
    await act(async () => {
      release();
      await Promise.resolve();
    });
  };
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  return { ...rendered, control: controlled.control, hold, resume, user };
}

const report = () => screen.findByRole('region', { name: 'Tax Report' });
const tile = async (name: string | RegExp) => within(await report()).findByRole('button', { name });
/** The Q3 tile once it names its net, which the page does only when every read is in. */
const netShown = () => tile(/^Q3 2026, Net \D*13\.00( CAD)?$/);
const failed = async () => within(await report()).findByText(LOAD_ERROR);
/** Lets reads that are not held finish, for a check that something stays away. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));

async function expectNoFigures() {
  const region = await report();
  // No word boundary: a tile's text runs its label into its net line ("Q3 2026Net $13.00").
  expect(region).not.toHaveTextContent(/Net /);
  expect(region).not.toHaveTextContent(/(?<!\d)0\.00/);
  expect(region).not.toHaveTextContent('No paid entries');
}

async function retry(app: ReturnType<typeof open>) {
  app.control.failReads = null;
  await app.user.click(within(await report()).getByRole('button', { name: 'Retry' }));
  await waitFor(async () => {
    expect(within(await report()).queryByText(LOAD_ERROR)).toBeNull();
  });
}

const PAGE_READS: [string, RegExp][] = [
  ['the chosen period and the year', PERIOD_READ],
  ['the Categories', /is_archived\s+FROM categories\b/],
  ['the first year', /MIN\(e\.occurred_on\)/],
];

describe('the Tax Report while it reads', () => {
  it.each(PAGE_READS)('shows no figure and no empty text while %s is read', async (_, match) => {
    const app = open(PAGE, { hold: match });
    await tile(/^Q3 2026/);
    await settle();
    await expectNoFigures();
    expect(within(await report()).queryByText(LOAD_ERROR)).toBeNull();
    expect(within(await report()).getByRole('radiogroup', { name: 'Book' })).toBeInTheDocument();
    await app.resume();
    expect(await netShown()).toBeInTheDocument();
  });

  it('steps one year at a time while the first year is read', async () => {
    const app = open('/reports/tax?period=2024-Q3&book=all', { hold: /MIN\(e\.occurred_on\)/ });
    await app.user.click(await tile('Next year'));
    expect(await tile('Full Year 2025')).toBeInTheDocument();
    expect(app.router.state.location.search).toContain('period=2025-Q3');
    await app.resume();
  });

  it('draws no tiles and writes nothing while the opening read runs', async () => {
    const app = open('/reports/tax', { hold: PERIOD_READ });
    await report();
    await settle();
    expect(within(await report()).queryByRole('group', { name: 'Quarters' })).toBeNull();
    expect(app.router.state.location.search).toBe('');
    await app.resume();
    await netShown();
    expect(app.router.state.location.search).toBe('?period=2026&book=all');
  });

  it('keeps the tapped tile focused and the toolbar there while its period is read', async () => {
    // The tapped tile is one that names a net, so its name changes while the period is read.
    const app = open('/reports/tax?period=2026-Q2&book=all');
    const tapped = await netShown();
    app.hold(PERIOD_READ);
    await app.user.click(tapped);
    await waitFor(() => {
      expect(app.router.state.location.search).toContain('period=2026-Q3');
    });
    await settle();
    expect(await tile(/^Q3 2026/)).toHaveFocus();
    expect(await tile(/^Q3 2026/)).toHaveAttribute('aria-pressed', 'true');
    expect(within(await report()).getByRole('radiogroup', { name: 'Book' })).toBeInTheDocument();
    await expectNoFigures();
    await app.resume();
    expect(await netShown()).toHaveFocus();
  });
});

/** No currency section, so no note, no tax tile and no "By tax". */
async function expectNoTaxSection() {
  const region = await report();
  expect(within(region).queryByRole('region', { name: 'CAD' })).toBeNull();
  expect(region).not.toHaveTextContent(/Tax collected|Tax paid|Net tax|By tax|Tax is included/);
}

describe('the Tax Report figures with no finished read', () => {
  it('leaves no figure of the last period up while the tapped one is read', async () => {
    const taxed = (id: string, date: string, taxLabel: string) =>
      sale(id, date, { categoryId: 'cat-salary' as CategoryId, taxLabel });
    const app = open('/reports/tax?period=2026-Q2&book=all', {}, [
      taxed('Spring HST', '2026-05-10', 'HST'),
      taxed('Spring GST', '2026-05-11', 'GST'),
      taxed('Sale', '2026-08-10', 'HST'),
    ]);
    const tapped = await netShown();
    expect(await within(await report()).findByRole('table', { name: 'By tax' })).toBeVisible();
    app.hold(PERIOD_READ);
    await app.user.click(tapped);
    await waitFor(() => {
      expect(app.router.state.location.search).toContain('period=2026-Q3');
    });
    await settle();
    await expectNoTaxSection();
    await expectNoFigures();
    expect(within(await report()).getByRole('group', { name: 'Quarters' })).toBeInTheDocument();
    expect(within(await report()).getByRole('radiogroup', { name: 'Book' })).toBeInTheDocument();
    await app.resume();
    expect(await within(await report()).findByRole('region', { name: 'CAD' })).toHaveTextContent(
      'Tax collected',
    );
  });

  it.each(PAGE_READS)('draws no tax section when %s fails', async (_, match) => {
    open(PAGE, { fail: match });
    expect(await failed()).toBeInTheDocument();
    await settle();
    await expectNoTaxSection();
  });

  it('draws no tax tile or note for an empty period', async () => {
    open('/reports/tax?period=2026-Q1&book=all');
    expect(
      await within(await report()).findByText('No paid entries in Q1 2026'),
    ).toBeInTheDocument();
    expect(await netShown()).toBeInTheDocument();
    await expectNoTaxSection();
  });
});

describe('a Tax Report read that fails', () => {
  it.each(PAGE_READS)(
    'says so when %s fails, keeps the tiles, and Retry reads again',
    async (_, match) => {
      const app = open(PAGE, { fail: match });
      expect(await failed()).toBeInTheDocument();
      expect(await tile(/^Q3 2026/)).toHaveAttribute('aria-pressed', 'true');
      await expectNoFigures();
      await retry(app);
      expect(await netShown()).toBeInTheDocument();
    },
  );

  it('does the same when only the chosen period fails', async () => {
    const app = open(PAGE);
    await netShown();
    app.control.failReads = PERIOD_READ;
    await app.user.click(await tile('Feb 2026'));
    expect(await failed()).toBeInTheDocument();
    await expectNoFigures();
    await retry(app);
    expect(await netShown()).toBeInTheDocument();
    expect(await tile('Feb 2026')).toHaveAttribute('aria-pressed', 'true');
  });

  it("does the same when only the shown year's read fails", async () => {
    const app = open(CUSTOM_PAGE, {}, [sale('Old', '2025-03-01')]);
    await waitFor(async () => {
      expect(await tile('Previous year')).not.toHaveAttribute('aria-disabled', 'true');
    });
    await settle();
    app.control.failReads = PERIOD_READ;
    await app.user.click(await tile('Previous year'));
    expect(await failed()).toBeInTheDocument();
    await expectNoFigures();
    await retry(app);
    expect(await tile(/^Q1 2025, Net/)).toBeInTheDocument();
  });

  it.each([
    ['the opening read', PERIOD_READ],
    ['the Books read', /is_archived\s+FROM books\b/],
  ])(
    'shows no tiles and leaves the address alone when %s fails with no period, then Retry opens',
    async (_, match) => {
      const app = open('/reports/tax', { fail: match });
      expect(await failed()).toBeInTheDocument();
      await settle();
      expect(within(await report()).queryByRole('group')).toBeNull();
      expect(within(await report()).queryByRole('radiogroup')).toBeNull();
      expect(app.router.state.location.search).toBe('');
      await retry(app);
      await netShown();
      expect(app.router.state.location.search).toBe('?period=2026&book=all');
    },
  );
});

describe('a Tax Report period with nothing in it', () => {
  it('says so under the tiles', async () => {
    open('/reports/tax?period=2026-Q1&book=all');
    const region = await report();
    expect(await within(region).findByText('No paid entries in Q1 2026')).toBeInTheDocument();
    expect(
      within(region).getByText('Pick another period, or clear some filters.'),
    ).toBeInTheDocument();
    expect(await netShown()).toBeInTheDocument();
    expect(within(region).queryByText(LOAD_ERROR)).toBeNull();
  });

  it('counts Home Entries under All, and not under business Books', async () => {
    const entries = [
      sale('Sale', '2026-05-10'),
      sale('Bread', '2026-08-10', {
        bookId: HOME_BOOK_ID,
        direction: 'outflow',
        taxRate: null,
        taxAmount: null,
      }),
    ];
    open(PAGE, {}, entries);
    // The net of Q2 shows that every read is in.
    expect(await tile(/^Q2 2026, Net/)).toBeInTheDocument();
    expect(await report()).not.toHaveTextContent('No paid entries');
    cleanup();
    open('/reports/tax?period=2026-Q3&book=business', {}, entries);
    expect(
      await within(await report()).findByText('No paid entries in Q3 2026'),
    ).toBeInTheDocument();
  });
});
