import { accountStatement, bookSeed, entrySeed, testAccount, testBook } from '@/db/testing';
import { type AccountId, type BookId, DEFAULT_ACCOUNT_ID } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { dec, LEDGER_SEED } from './helpers/ledger-seed';
import { renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', kind: 'business', sortOrder: 1 });
const OLD_CARD = 'acc-old' as AccountId;
const SEED = [
  ...LEDGER_SEED,
  ...bookSeed([SHOP]),
  accountStatement(testAccount({ id: OLD_CARD, name: 'Old Card', isClosed: true })),
  ...entrySeed([
    dec('Paint', '2026-12-04', { bookId: SHOP.id }),
    dec('Refund', '2026-12-10', { accountId: OLD_CARD }),
    dec('Spring', '2026-03-10'),
  ]),
];
const CASH = `/reports/ledger/${DEFAULT_ACCOUNT_ID}`;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.useRealTimers();
  delete (window as { matchMedia?: unknown }).matchMedia;
  window.sessionStorage.clear();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

function open(path: string, historyKey = 'k1') {
  const rendered = renderApp({ path, historyKey, seed: SEED });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

describe('One-Account Monthly Ledger', () => {
  it('shows the Account and month in its page header', async () => {
    open(`${CASH}?month=2026-12`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Monthly Notebook Ledger' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Monthly Journal')).toBeInTheDocument();
    expect(screen.getByText('Cash · December 2026')).toBeInTheDocument();
  });

  it('lists the Account Entries of every Book, and no other Account or month', async () => {
    const { user } = open(`${CASH}?month=2026-12`);
    expect(await screen.findByText('Coffee')).toBeInTheDocument();
    // A business Book's Entry shows with no Book switch to ask for it.
    expect(screen.getByText('Paint')).toBeInTheDocument();
    expect(screen.queryByText('Dollar')).toBeNull();
    expect(screen.queryByText('Refund')).toBeNull();
    const page = screen
      .getByRole('heading', { name: 'Monthly Notebook Ledger' })
      .closest('section');
    if (page === null) throw new Error('The ledger is missing');
    expect(within(page).queryByRole('radiogroup', { name: 'Book' })).toBeNull();
    expect(within(page).getByRole('button', { name: 'Filters' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(await screen.findByText('Old')).toBeInTheDocument();
    expect(screen.queryByText('Coffee')).toBeNull();
  });

  it('offers no Accounts filter, and a stored Account choice does not count', async () => {
    window.sessionStorage.setItem(
      'reports-ledger:k1',
      JSON.stringify({
        scope: null,
        panel: `account=${OLD_CARD}&cur=CAD`,
        minAmount: '',
        maxAmount: '',
      }),
    );
    const { user } = open(`${CASH}?month=2026-12`, 'k1');
    // Only the currency counts; the Cash Entries still show under the stored Old Card choice.
    expect(await screen.findByText('Coffee')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Filters (1)' }));
    const panel = await screen.findByRole('dialog', { name: 'Filters' });
    expect(within(panel).getByRole('heading', { name: 'Categories' })).toBeVisible();
    expect(within(panel).queryByRole('heading', { name: 'Accounts' })).toBeNull();
  });

  it('still offers the Accounts filter on the all-Accounts ledger', async () => {
    const { user } = open('/reports?month=2026-12');
    await user.click(await screen.findByRole('button', { name: 'Filters' }));
    const panel = await screen.findByRole('dialog', { name: 'Filters' });
    expect(within(panel).getByRole('heading', { name: 'Accounts' })).toBeVisible();
  });

  it('ignores the top bar Book', async () => {
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'home' as BookId } });
    });
    open(`${CASH}?month=2026-12`);
    expect(await screen.findByText('Paint')).toBeInTheDocument();
  });

  it('keeps the Account and month in the address across a reload', async () => {
    const { user, router } = open(`${CASH}?month=2026-03`);
    expect(await screen.findByText('Spring')).toBeInTheDocument();
    expect(screen.getByText('Cash · March 2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    await waitFor(() => {
      expect(router.state.location.search).toBe('?month=2026-04');
    });
    expect(router.state.location.pathname).toBe(CASH);
  });

  it('opens a closed Account', async () => {
    open(`/reports/ledger/${OLD_CARD}?month=2026-12`);
    expect(await screen.findByText('Old Card · December 2026')).toBeInTheDocument();
    expect(await screen.findByText('Refund')).toBeInTheDocument();
  });

  it('shows the ledger error for an unknown Account', async () => {
    open('/reports/ledger/nobody?month=2026-12');
    expect(await screen.findByText('Ledger unavailable')).toBeInTheDocument();
    expect(screen.getByText('The monthly ledger could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download CSV' })).toBeNull();
  });

  it('opens the Entry editor over the same Account and month, and Close returns to them', async () => {
    const { router, user } = open(`${CASH}?month=2026-12`);
    await user.click(await screen.findByText('Coffee'));
    const dialog = await screen.findByRole('dialog');
    expect(router.state.location.pathname).toMatch(/^\/entries\//);
    // The ledger stays drawn behind the dialog.
    expect(screen.getByText('Cash · December 2026', { exact: false })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /close/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(router.state.location.pathname).toBe(CASH);
    expect(router.state.location.search).toBe('?month=2026-12');
    expect(screen.getByText('Cash · December 2026')).toBeInTheDocument();
  });
});
