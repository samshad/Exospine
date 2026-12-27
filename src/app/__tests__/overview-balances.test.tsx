import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, BookId, CurrencyCode, EntryId, MinorUnits } from '@/domain';
import { moneyMatch } from '@/test/money-text';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

function book(id: string, name: string): Statement {
  return {
    sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
      VALUES (?, ?, 'business', 0, 0)`,
    params: [id, name],
  };
}

function account(
  id: string,
  currency: string,
  extra: { book?: string; closed?: boolean } = {},
): Statement {
  return accountStatement(
    testAccount({
      id: id as AccountId,
      name: id,
      currency: currency as CurrencyCode,
      defaultBookId: (extra.book ?? null) as BookId | null,
      isClosed: extra.closed === true,
    }),
  );
}

function inflow(id: string, accountId: string, currency: string, amount: number): Statement[] {
  return entrySeed([
    testEntry({
      id: id as EntryId,
      accountId: accountId as AccountId,
      currency: currency as never,
      amount: amount as MinorUnits,
      direction: 'inflow',
      categoryId: null,
    }),
  ]);
}

function tileOf(text: RegExp | string): HTMLElement {
  const tile = screen.getByText(text).closest('li');
  if (tile === null) throw new Error('tile not found');
  return tile;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

describe('Overview balances', () => {
  it('orders tiles Main Currency first then A to Z, with counts, tags and the note', async () => {
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        account('usd1', 'USD'),
        account('eur1', 'EUR'),
        account('eur2', 'EUR'),
        account('cad-old', 'CAD', { closed: true }),
        account('gbp-old', 'GBP', { closed: true }),
        ...inflow('e1', 'eur1', 'EUR', 5000),
      ],
    });
    expect(await screen.findByRole('heading', { name: 'Balances' })).toBeInTheDocument();
    expect(await screen.findByText('1 active account · 1 closed')).toBeInTheDocument();
    const tiles = screen
      .getAllByRole('listitem')
      .filter((li) => li.textContent.includes('active account'));
    expect(tiles.map((t) => t.textContent)).toEqual([
      expect.stringMatching(/^Primary.*CAD.*1 active account · 1 closed$/),
      expect.stringMatching(/EUR.*2 active accounts$/),
      expect.stringMatching(/USD.*1 active account$/),
    ]);
    expect(within(tileOf('2 active accounts')).getByText(/50\.00/)).toBeInTheDocument();
    expect(screen.queryByText(/GBP/)).toBeNull();
    expect(screen.queryByText('Filtered')).toBeNull();
    expect(screen.getAllByText('Primary')).toHaveLength(1);
    expect(
      screen.getByText(
        'Separate currencies: Each currency shows its own total and is never mixed together.',
      ),
    ).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Accounts →' });
    expect(link).toHaveAttribute('href', '/accounts');
    // With large text the link goes to a line of its own.
    expect(link.parentElement).toHaveClass('flex-wrap');
  });

  it('shows no note with one tile, next to the welcome card on an empty Ledger', async () => {
    renderApp({ path: '/overview', seed: ONBOARDED });
    expect(await screen.findByText('1 active account')).toBeInTheDocument();
    expect(screen.queryByText(/^Separate currencies/)).toBeNull();
    expect(await screen.findByRole('region', { name: 'Welcome' })).toBeInTheDocument();
  });

  it('tags every tile Filtered in a Book view and drops Primary when it is outside', async () => {
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        book('biz', 'Acme'),
        book('biz2', 'Beta'),
        account('usd1', 'USD', { book: 'biz' }),
      ],
    });
    await screen.findAllByText('1 active account');
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'biz' as BookId } });
    });
    expect(await screen.findByText('Filtered')).toBeInTheDocument();
    expect(screen.getByText(/USD/)).toBeInTheDocument();
    expect(screen.queryByText(/CAD/)).toBeNull();
    expect(screen.queryByText('Primary')).toBeNull();
  });

  it('names the Book when a single Book has no active accounts, with the link', async () => {
    renderApp({
      path: '/overview',
      seed: [...ONBOARDED, book('biz', 'Acme'), book('biz2', 'Beta')],
    });
    await screen.findByText('1 active account');
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'biz2' as BookId } });
    });
    expect(await screen.findByText('No active accounts in Beta.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Accounts →' })).toBeInTheDocument();
  });

  it('uses the Book name for the only Business Book and "this view" for several', async () => {
    renderApp({ path: '/overview', seed: [...ONBOARDED, book('biz', 'Acme')] });
    await screen.findByText('1 active account');
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'all-except', bookId: 'home' as BookId } });
    });
    expect(await screen.findByText('No active accounts in Acme.')).toBeInTheDocument();
  });

  it('says "this view" when several Business Books have no accounts', async () => {
    renderApp({
      path: '/overview',
      seed: [...ONBOARDED, book('biz', 'Acme'), book('biz2', 'Beta')],
    });
    await screen.findByText('1 active account');
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'all-except', bookId: 'home' as BookId } });
    });
    expect(await screen.findByText('No active accounts in this view.')).toBeInTheDocument();
  });

  it('uses compact short numbers for Balances and Cash Flow KPIs but not Recent Entries', async () => {
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        {
          sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, ?)',
          params: ['shortNumbers', 'compact', 1],
        },
        ...entrySeed([
          testEntry({
            id: 'e-big' as EntryId,
            amount: 120_000_00 as MinorUnits,
            direction: 'inflow',
            categoryId: 'cat-salary' as never,
            occurredOn: '2026-12-10' as never,
            title: 'Big Deposit',
          }),
        ]),
      ],
    });

    expect(await screen.findByRole('heading', { name: 'Balances' })).toBeInTheDocument();
    expect(within(tileOf('1 active account')).getByText(/\$120K/)).toBeInTheDocument();
    const cashFlow = screen.getByRole('region', { name: 'December cash flow' });
    expect(within(cashFlow).getAllByText(/\$120K/).length).toBeGreaterThanOrEqual(2);
    const recent = screen.getByRole('region', { name: 'Recent Activity' });
    expect(within(recent).getByText(moneyMatch('+$120,000.00 CAD'))).toBeInTheDocument();
  });
});
