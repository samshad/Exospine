import {
  accountStatement,
  entrySeed,
  testAccount,
  testEntry,
  testTransferHalf,
} from '@/db/testing';
import type { Statement } from '@/db';
import type { AccountId, BookId, CivilDate, CurrencyCode, EntryId, MinorUnits } from '@/domain';
import { moneyMatch, moneyText } from '@/test/money-text';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const day = (value: string) => value as CivilDate;
const id = (value: string) => value as EntryId;

function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('expected a value');
  return value;
}

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

const BUSINESS: Statement = {
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('biz', 'Acme', 'business', 0, 0)`,
};
// A second Business Book keeps a single-Book scope offered by the switcher.
const BUSINESS_TWO: Statement = {
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('biz2', 'Beta', 'business', 0, 0)`,
};
const CHEQUING: Statement = accountStatement(
  testAccount({ id: 'chq' as AccountId, name: 'Chequing', last4: '1234' }),
);
const half = (idValue: string, direction: 'outflow' | 'inflow', account: string, book?: string) =>
  testTransferHalf({
    id: id(idValue),
    transferGroup: 'g1',
    direction,
    accountId: account as AccountId,
    amount: 2500 as MinorUnits,
    ...(book === undefined ? {} : { bookId: book as BookId }),
  });

describe('Entries list', () => {
  it('shows the empty state with a New Entry link', async () => {
    renderApp({ path: '/entries', seed: ONBOARDED });
    expect(await screen.findByText('No entries yet.')).toBeInTheDocument();
    expect(
      screen.getByText('Add an expense, income, or transfer to get started.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Entries' })).toBeInTheDocument();
    for (const link of screen.getAllByRole('link', { name: 'New Entry' })) {
      expect(link).toHaveAttribute('href', '/entries/new');
    }
    expect(screen.getAllByRole('link', { name: 'New Entry' })).toHaveLength(2);
  });

  it('says the entries could not load and shows them after Retry', async () => {
    const user = userEvent.setup();
    const controlled = controlledStart([
      ...ONBOARDED,
      ...entrySeed([testEntry({ id: id('a'), title: 'Lunch' })]),
    ]);
    controlled.control.failReads = /FROM entries/;
    renderApp({ path: '/entries', start: controlled.start });

    expect(await screen.findByText('Could not load your entries.')).toBeVisible();
    expect(screen.queryByText('No entries yet.')).toBeNull();
    controlled.control.failReads = null;
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('button', { name: /Lunch/ })).toBeVisible();
    expect(screen.queryByText('Could not load your entries.')).toBeNull();
  });

  it('groups Entries by day with a net per currency and a signed row', async () => {
    const seed = entrySeed([
      testEntry({ id: id('a'), amount: 1200 as MinorUnits, occurredOn: day('2026-12-12') }),
      testEntry({
        id: id('b'),
        amount: 5000 as MinorUnits,
        direction: 'inflow',
        categoryId: null,
        title: 'Refund',
        occurredOn: day('2026-12-12'),
      }),
      testEntry({
        id: id('c'),
        amount: 700 as MinorUnits,
        currency: 'USD' as CurrencyCode,
        occurredOn: day('2026-12-12'),
      }),
      testEntry({ id: id('d'), amount: 300 as MinorUnits, occurredOn: day('2026-12-11') }),
      testEntry({ id: id('e'), amount: 900 as MinorUnits, occurredOn: day('2026-12-01') }),
    ]);
    renderApp({ path: '/entries', seed: [...ONBOARDED, ...seed] });

    const today = must((await screen.findByText('Today · Dec 12')).parentElement);
    expect(within(today).getByText(moneyText('+$38.00 CAD'))).toBeInTheDocument();
    expect(within(today).getByText(moneyText('−$7.00 USD'))).toBeInTheDocument();
    const yesterday = must(screen.getByText('Yesterday · Dec 11').parentElement);
    expect(within(yesterday).getByText(moneyText('−$3.00 CAD'))).toBeInTheDocument();
    const older = must(screen.getByText('Dec 1, 2026').parentElement);
    expect(within(older).getByText(moneyText('−$9.00 CAD'))).toBeInTheDocument();

    const row = screen.getByRole('button', { name: moneyMatch('−$12.00 CAD') });
    expect(row).toHaveTextContent('Groceries');
    expect(screen.getByRole('button', { name: /Refund/ })).toHaveTextContent(
      moneyText('+$50.00 CAD'),
    );
  });

  it('loads the second page when the list nears its end', async () => {
    const entries = Array.from({ length: 250 }, (_, index) =>
      testEntry({
        id: id(`e-${String(index).padStart(3, '0')}`),
        title: `Item ${String(index).padStart(3, '0')}`,
      }),
    );
    renderApp({ path: '/entries', seed: [...ONBOARDED, ...entrySeed(entries)] });
    // Newest first: the highest id leads, and the oldest sits on page two.
    await screen.findByRole('button', { name: /Item 249/ });
    expect(screen.queryByRole('button', { name: /Item 000/ })).toBeNull();

    const scroller = must(document.querySelector<HTMLElement>('[data-virtual-scroll]'));
    scroller.scrollTop = 1_000_000;
    scroller.dispatchEvent(new Event('scroll'));

    expect(await screen.findByRole('button', { name: /Item 000/ })).toBeInTheDocument();
  });

  it('shows a Transfer with both halves as one From → To row, unsigned', async () => {
    const seed = [
      CHEQUING,
      ...entrySeed([half('out', 'outflow', 'chq'), half('in', 'inflow', 'default')]),
    ];
    renderApp({ path: '/entries', seed: [...ONBOARDED, ...seed] });
    const row = await screen.findByRole('button', { name: /Chequing ••1234\s*→ Cash/ });
    expect(row).toHaveTextContent('$25.00 CAD');
    expect(row).not.toHaveTextContent(moneyText('+$25.00'));
    expect(screen.getAllByRole('img', { name: 'Transfer' })).toHaveLength(1);
  });

  it('follows the Book scope and shows a lone Transfer half signed', async () => {
    const seed = [
      BUSINESS,
      BUSINESS_TWO,
      CHEQUING,
      ...entrySeed([half('out', 'outflow', 'chq'), half('in', 'inflow', 'default', 'biz')]),
    ];
    renderApp({ path: '/entries', seed: [...ONBOARDED, ...seed] });
    await screen.findByRole('button', { name: /Chequing ••1234\s*→ Cash/ });
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'biz' as BookId } });
    });
    const lone = await screen.findByRole('button', { name: moneyMatch('+$25.00 CAD') });
    expect(lone).toHaveTextContent('Cash');
    expect(screen.queryByText(/→/)).toBeNull();
  });

  it('names the Account with its last four, "No account" and "Unknown account"', async () => {
    const seed = [
      CHEQUING,
      ...entrySeed([
        testEntry({ id: id('a'), title: 'Has last4', accountId: 'chq' as AccountId }),
        testEntry({ id: id('b'), title: 'None', accountId: null }),
        testEntry({ id: id('c'), title: 'Gone', accountId: 'nope' as AccountId }),
      ]),
    ];
    renderApp({ path: '/entries', seed: [...ONBOARDED, ...seed] });
    expect(await screen.findByRole('button', { name: /Has last4/ })).toHaveTextContent(
      'Chequing ••1234',
    );
    expect(screen.getByRole('button', { name: /None/ })).toHaveTextContent('No account');
    expect(screen.getByRole('button', { name: /Gone/ })).toHaveTextContent('Unknown account');
  });

  it('shows the Equivalent under the amount', async () => {
    const seed = entrySeed([
      testEntry({
        id: id('a'),
        title: 'Hotel',
        currency: 'EUR' as CurrencyCode,
        equivalentAmount: 1800 as MinorUnits,
        equivalentCurrency: 'CAD' as CurrencyCode,
      }),
    ]);
    renderApp({ path: '/entries', seed: [...ONBOARDED, ...seed] });
    expect(await screen.findByRole('button', { name: /Hotel/ })).toHaveTextContent('$18.00 CAD');
  });

  it('links to Recently Deleted at the foot', async () => {
    renderApp({ path: '/entries', seed: ONBOARDED });
    const link = await screen.findByRole('link', { name: 'Recently Deleted' });
    expect(link).toHaveAttribute('href', '/settings/recently-deleted');
  });
});
