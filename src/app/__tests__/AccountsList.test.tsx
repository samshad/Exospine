import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, BookId, CurrencyCode, EntryId, MinorUnits } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

const BUSINESS: Statement = {
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('biz', 'Acme', 'business', 0, 0)`,
};
// A second Business Book keeps a single-Book scope offered by the switcher.
const BUSINESS_TWO: Statement = {
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('biz2', 'Beta', 'business', 0, 0)`,
};

function account(
  id: string,
  name: string,
  extra: { last4?: string; colour?: number; book?: string; closed?: boolean; currency?: string },
): Statement {
  return accountStatement(
    testAccount({
      id: id as AccountId,
      name,
      last4: extra.last4 ?? null,
      currency: (extra.currency ?? 'CAD') as CurrencyCode,
      defaultBookId: (extra.book ?? null) as BookId | null,
      colour: extra.colour ?? null,
      isClosed: extra.closed === true,
    }),
  );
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

describe('Accounts list', () => {
  it('says the Accounts could not load and shows them after Retry', async () => {
    const user = userEvent.setup();
    const controlled = controlledStart([...ONBOARDED, account('chq', 'Chequing', {})]);
    controlled.control.failReads = /FROM accounts/;
    renderApp({ path: '/accounts', start: controlled.start });

    expect(await screen.findByText('Could not load your Accounts.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Active Accounts' })).not.toBeInTheDocument();

    controlled.control.failReads = null;
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'Retry' }));
    });
    expect(await screen.findByRole('heading', { name: 'Chequing' })).toBeInTheDocument();
    expect(screen.queryByText('Could not load your Accounts.')).not.toBeInTheDocument();
  });

  it('shows the empty state when the viewed Book has no accounts', async () => {
    renderApp({ path: '/accounts', seed: [...ONBOARDED, BUSINESS, BUSINESS_TWO] });
    await screen.findByRole('heading', { name: 'Cash' });
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'biz' as BookId } });
    });
    expect(await screen.findByText('No accounts yet')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Create an account for chequing, credit cards, or foreign currency balances.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Accounts' })).toBeInTheDocument();
  });

  it('shows cards with balance, code, entry count and last four', async () => {
    const entries = entrySeed([
      testEntry({
        id: 'e1' as EntryId,
        accountId: 'chq' as AccountId,
        amount: 2500 as MinorUnits,
        direction: 'inflow',
        categoryId: null,
      }),
    ]);
    renderApp({
      path: '/accounts',
      seed: [
        ...ONBOARDED,
        account('chq', 'Chequing', { last4: '1234', colour: 0xff2e7d32 }),
        ...entries,
      ],
    });
    const card = (await screen.findByRole('heading', { name: 'Chequing' })).closest('li');
    if (card === null) throw new Error('card not found');
    expect(within(card).getByText('CAD')).toBeInTheDocument();
    expect(within(card).getByText('•••• 1234')).toBeInTheDocument();
    expect(within(card).getByText('$25.00 CAD')).toBeInTheDocument();
    expect(within(card).getByText('1 recorded entry')).toBeInTheDocument();
    const cash = screen.getByRole('heading', { name: 'Cash' }).closest('li');
    if (cash === null) throw new Error('card not found');
    expect(within(cash).getByText('Direct')).toBeInTheDocument();
    expect(within(cash).getByText('Default Account')).toBeInTheDocument();
    expect(within(cash).getByText('0 recorded entries')).toBeInTheDocument();
    expect(screen.getByText('Click any account to see its entries.')).toBeInTheDocument();
    expect(screen.queryByText('Closed Accounts')).not.toBeInTheDocument();
  });

  it('puts closed accounts in their own section with the read-only note', async () => {
    renderApp({
      path: '/accounts',
      seed: [...ONBOARDED, account('old', 'Old card', { closed: true })],
    });
    expect(await screen.findByRole('heading', { name: 'Closed Accounts' })).toBeInTheDocument();
    const card = screen.getByRole('heading', { name: 'Old card' }).closest('li');
    if (card === null) throw new Error('card not found');
    expect(within(card).getByText('Closed · Read-only')).toBeInTheDocument();
    expect(
      within(card).getByText('Read-only history — copy entries to Cash in Entries.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Active Accounts' })).toBeInTheDocument();
  });

  it('follows the Book scope and shows the business Book pill', async () => {
    renderApp({
      path: '/accounts',
      seed: [
        ...ONBOARDED,
        BUSINESS,
        BUSINESS_TWO,
        account('biz-acc', 'Shop', { book: 'biz' }),
        account('home-acc', 'Joint', { book: 'home' }),
      ],
    });
    const shop = (await screen.findByRole('heading', { name: 'Shop' })).closest('li');
    if (shop === null) throw new Error('card not found');
    expect(within(shop).getByText('Acme')).toBeInTheDocument();
    const joint = screen.getByRole('heading', { name: 'Joint' }).closest('li');
    if (joint === null) throw new Error('card not found');
    expect(within(joint).queryByText('Home')).not.toBeInTheDocument();

    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'biz' as BookId } });
    });
    expect(screen.getByRole('heading', { name: 'Shop' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Cash' })).not.toBeInTheDocument();

    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'home' as BookId } });
    });
    expect(screen.queryByRole('heading', { name: 'Shop' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cash' })).toBeInTheDocument();
  });

  it('filters by currency chips, keeps the choice in the address and clears it', async () => {
    const { router } = renderApp({
      path: '/accounts',
      seed: [...ONBOARDED, account('usd', 'Travel', { currency: 'USD' })],
    });
    await screen.findByRole('heading', { name: 'Travel' });
    expect(screen.getByRole('heading', { name: 'Cash' })).toBeInTheDocument();
    expect(screen.queryByText('Showing USD accounts.')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'USD' }));
    expect(screen.getByText('Showing USD accounts.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Cash' })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('?currency=USD');
    expect(screen.getByRole('button', { name: 'USD' })).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'USD' }));
    expect(screen.getByRole('heading', { name: 'Cash' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('');

    await userEvent.click(screen.getByRole('button', { name: 'USD' }));
    await userEvent.click(screen.getByRole('button', { name: 'Show all currencies' }));
    expect(screen.getByRole('heading', { name: 'Cash' })).toBeInTheDocument();
  });

  it('opens already filtered from the address; an unused code shows all', async () => {
    renderApp({
      path: '/accounts?currency=usd',
      seed: [...ONBOARDED, account('usd', 'Travel', { currency: 'USD' })],
    });
    await screen.findByRole('heading', { name: 'Travel' });
    expect(screen.getByText('Showing USD accounts.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Cash' })).not.toBeInTheDocument();
  });

  it('shows no chips for one currency and ignores an unused code', async () => {
    renderApp({ path: '/accounts?currency=EUR', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Cash' });
    expect(screen.queryByText(/^Showing /)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'CAD' })).not.toBeInTheDocument();
  });

  it('shows the filtered empty state when the currency is used only outside the Book scope', async () => {
    renderApp({
      path: '/accounts?currency=CAD',
      seed: [
        ...ONBOARDED,
        BUSINESS,
        BUSINESS_TWO,
        account('shop', 'Shop', { book: 'biz', currency: 'USD' }),
      ],
    });
    await screen.findByRole('heading', { name: 'Cash' });
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'biz' as BookId } });
    });
    expect(await screen.findByText('No accounts in this currency')).toBeInTheDocument();
    expect(
      screen.getByText('Clear the currency filter to inspect all active and closed accounts.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('No accounts yet')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Show all currencies' }));
    expect(await screen.findByRole('heading', { name: 'Shop' })).toBeInTheDocument();
    expect(screen.queryByText('No accounts in this currency')).not.toBeInTheDocument();
  });

  it('puts the Primary badge on the preselected Account and moves it with the toggle', async () => {
    renderApp({
      path: '/accounts',
      seed: [...ONBOARDED, account('chq', 'Chequing', {}), account('old', 'Old', { closed: true })],
    });
    const cash = (await screen.findByRole('heading', { name: 'Cash' })).closest('li');
    const chq = screen.getByRole('heading', { name: 'Chequing' }).closest('li');
    const old = screen.getByRole('heading', { name: 'Old' }).closest('li');
    if (cash === null || chq === null || old === null) throw new Error('card not found');
    expect(within(cash).getByText('Primary')).toBeInTheDocument();
    expect(within(cash).getByRole('button', { name: 'Primary account' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(old).getByRole('button', { name: 'Make primary account' })).toBeDisabled();

    await userEvent.click(within(chq).getByRole('button', { name: 'Make primary account' }));
    expect(await within(chq).findByText('Primary')).toBeInTheDocument();
    expect(within(cash).queryByText('Primary')).not.toBeInTheDocument();
  });

  it('navigates to /entries?account=<id> from card tap or "View Entries" and shows "Details" on open and Closed cards', async () => {
    const { router } = renderApp({
      path: '/accounts',
      seed: [...ONBOARDED, account('chq', 'Chequing', {}), account('old', 'Old', { closed: true })],
    });
    const chq = (await screen.findByRole('heading', { name: 'Chequing' })).closest('li');
    const old = screen.getByRole('heading', { name: 'Old' }).closest('li');
    if (chq === null || old === null) throw new Error('card not found');

    expect(within(chq).getByRole('link', { name: 'View Entries' })).toHaveAttribute(
      'href',
      '/entries?account=chq',
    );
    expect(within(chq).getByRole('link', { name: 'Details' })).toHaveAttribute(
      'href',
      '/accounts/chq',
    );
    expect(within(old).getByRole('link', { name: 'Details' })).toHaveAttribute(
      'href',
      '/accounts/old',
    );

    await userEvent.click(within(chq).getByRole('link', { name: 'Chequing' }));
    expect(router.state.location.pathname).toBe('/entries');
    expect(router.state.location.search).toBe('?account=chq');
  });
});
