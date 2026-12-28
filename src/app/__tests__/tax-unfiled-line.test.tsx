// @vitest-environment jsdom
/** The Tax page names the tax payments that belong to no filed period (#706). */
import { entrySeed } from '@/db/testing';
import { type CivilDate, type CurrencyCode, HOME_BOOK_ID } from '@/domain';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { startClock } from './helpers/schedule-app';
import { SHOP, taxSeed } from './helpers/tax-entry-seed';
import {
  type App,
  filed,
  markButton,
  open,
  PAGE,
  press,
  q3,
  settle,
} from './helpers/tax-filing-screen';
import { drawn, settled } from './helpers/tax-payment-seed';

beforeEach(startClock);
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

const LINE = /^Tax payments with no filed period:/;
const LINK = 'See all tax payments';
const HINT = 'If you unmarked a period, mark it as filed again to put its payments back.';
const hints = () => screen.queryAllByText(HINT);
const lines = () => screen.queryAllByText(LINE).map((one) => one.textContent);
const links = () => screen.queryAllByRole('link', { name: LINK });
const line = (amount: string) => `Tax payments with no filed period: ${amount}`;
const shows = (...amounts: string[]) =>
  waitFor(() => {
    expect(lines()).toEqual(amounts.map(line));
    // One link under the lines, however many there are, and none without a line.
    expect(links()).toHaveLength(amounts.length === 0 ? 0 : 1);
    expect(hints()).toHaveLength(amounts.length === 0 ? 0 : 1);
  });

type Seed = Parameters<typeof settled>;
const openWith = (payments: Seed[], filings = [q3()]) =>
  open(PAGE, {
    only: taxSeed(...filings, ...entrySeed(payments.map((one) => settled(...one)))),
  });
const none = async (app: ReturnType<typeof openWith>) => {
  await drawn();
  await settle();
  expect(lines()).toEqual([]);
  expect(links()).toEqual([]);
  expect(hints()).toEqual([]);
  return app;
};
const unmark = async (app: App) => {
  await app.user.click(await drawn());
  await screen.findByText('Filing unmarked.');
};
const goTo = (app: ReturnType<typeof openWith>, path: string) =>
  act(async () => {
    await app.router.navigate(path);
  });

describe('which payments the line counts', () => {
  it('has no line without such a payment, also for filed periods not on the page', async () => {
    await none(
      openWith(
        [[5000], [700, {}, 'q1'], [900, {}, 'last-year']],
        [
          q3(),
          filed('q1', '2026-01-01', '2026-03-31'),
          filed('last-year', '2025-07-01', '2025-09-30'),
        ],
      ),
    );
  });

  it('counts a payment that names no filing, as from a CSV', async () => {
    openWith([[12000, { taxFilingId: null }]]);
    await shows('$120.00 CAD');
  });

  it('says one line per currency, whatever the Book', async () => {
    openWith([
      [12000, {}, 'gone'],
      [500, { currency: 'USD' as CurrencyCode, bookId: HOME_BOOK_ID, taxFilingId: null }],
    ]);
    await shows('$120.00 CAD', '$5.00 USD');
  });

  it('subtracts a refund within its own period only', async () => {
    openWith([
      [15000, {}, 'gone-1'],
      [-3000, {}, 'gone-1'],
      [-20000, {}, 'gone-2'],
    ]);
    await shows('$120.00 CAD');
  });

  const loose = { taxFilingId: null };
  const dollars = { ...loose, currency: 'USD' as CurrencyCode, bookId: HOME_BOOK_ID };

  it.each([
    [
      'a larger refund',
      [
        [12000, loose],
        [-20000, loose],
      ] satisfies Seed[],
      '$120.00 CAD',
    ],
    [
      'a smaller refund',
      [
        [5000, loose],
        [-2000, loose],
      ] satisfies Seed[],
      '$50.00 CAD',
    ],
    [
      'a refund in dollars',
      [
        [12000, loose],
        [-20000, dollars],
      ] satisfies Seed[],
      '$120.00 CAD',
    ],
    [
      'a refund in another one',
      [
        [500, dollars],
        [-20000, loose],
      ] satisfies Seed[],
      '$5.00 USD',
    ],
  ])('shows what was paid with no filing beside %s (#700)', async (_, payments, amount) => {
    openWith(payments);
    await shows(amount);
  });

  it.each([
    ['a scheduled payment', [[900, { status: 'scheduled' as const }, 'gone']] satisfies Seed[]],
    ['a refund alone', [[-900, {}, 'gone']] satisfies Seed[]],
    ['refunds alone with no filing', [[-900, { taxFilingId: null }]] satisfies Seed[]],
  ])('has no line for %s', async (_, payments) => {
    await none(openWith(payments));
  });
});

describe('around an unmark', () => {
  it('shows while the filing is in Recently Deleted and goes on Undo', async () => {
    const app = await none(openWith([[12000]]));
    await unmark(app);
    await shows('$120.00 CAD');
    await app.user.click(screen.getByRole('button', { name: 'Undo' }));
    await drawn();
    await shows();
  });

  it('goes when the period is filed again', async () => {
    const app = openWith([[12000]]);
    await unmark(app);
    await shows('$120.00 CAD');
    await app.user.click(await markButton());
    await press(app, 'Mark Filed');
    await drawn();
    await shows();
  });

  it('goes when the filing is restored from Recently Deleted', async () => {
    const app = openWith([[12000]]);
    await unmark(app);
    await goTo(app, '/settings/recently-deleted');
    const row = await screen.findByRole('listitem', { name: /^Q3 2026/ });
    await app.user.click(within(row).getByRole('button', { name: 'Restore' }));
    await settle();
    await goTo(app, PAGE);
    await drawn();
    await shows();
  });
});

describe('the link under the lines', () => {
  it('is apart from the amount, which is plain text', async () => {
    openWith([[12000, { taxFilingId: null }]]);
    await shows('$120.00 CAD');
    const amount = screen.getByText(LINE);
    expect(amount.closest('a')).toBeNull();
    // jsdom lays nothing out: these classes let a long amount break, and a finger hit the link.
    expect(amount).toHaveClass('wrap-anywhere');
    expect(links()[0]).toHaveClass('min-h-11');
  });

  it('comes after the sums and what to do about them (#700)', async () => {
    openWith([
      [12000, { taxFilingId: null }],
      [500, { currency: 'USD' as CurrencyCode, bookId: HOME_BOOK_ID, taxFilingId: null }],
    ]);
    await shows('$120.00 CAD', '$5.00 USD');
    const [hint, link] = [screen.getByText(HINT), screen.getByRole('link', { name: LINK })];
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;
    for (const sum of screen.getAllByText(LINE)) {
      expect(sum.compareDocumentPosition(hint) & follows).toBeTruthy();
    }
    expect(hint.compareDocumentPosition(link) & follows).toBeTruthy();
  });

  it('opens every tax payment, whatever Entries was narrowed to before', async () => {
    const app = openWith([
      [12000, { taxFilingId: null, title: 'From the bank file' }],
      [500, { title: 'Long ago', occurredOn: '2024-02-01' as CivilDate }],
      [700, { title: 'In dollars', currency: 'USD' as CurrencyCode, bookId: HOME_BOOK_ID }],
    ]);
    await goTo(app, '/entries?from=2026-01-01&to=2026-01-31&cur=CAD&dir=in&sort=largest');
    await app.user.type(
      await screen.findByRole('textbox', { name: /^Search by name/ }),
      'nothing like it',
    );
    await settle();
    await goTo(app, PAGE);
    await shows('$120.00 CAD');
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: SHOP.id } });
    });
    await app.user.click(screen.getByRole('link', { name: LINK }));
    for (const title of ['From the bank file', 'Long ago', 'In dollars']) {
      expect(await screen.findByText(title)).toBeInTheDocument();
    }
    expect(app.router.state.location.pathname).toBe('/entries');
    expect(app.router.state.location.search).toBe('?type=tax-payment');
    expect(screen.getByRole('textbox', { name: /^Search by name/ })).toHaveValue('');
    expect(
      screen.getAllByRole('button', { name: /^Remove filter: / }).map((chip) => chip.ariaLabel),
    ).toEqual(['Remove filter: Type: Tax payments']);
    expect(useBookScopeStore.getState().scope).toEqual({ kind: 'all' });
  });
});
