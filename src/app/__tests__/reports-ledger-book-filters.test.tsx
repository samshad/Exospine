import { bookSeed, entrySeed, testBook } from '@/db/testing';
import { type BookId, type BookScope, DEFAULT_ACCOUNT_ID } from '@/domain';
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
const FARM = testBook({ id: 'farm' as BookId, name: 'Gamma Farm', kind: 'business', sortOrder: 2 });
const HOME: BookScope = { kind: 'one', bookId: 'home' as BookId };
const SEED = [
  ...LEDGER_SEED,
  ...bookSeed([SHOP]),
  ...entrySeed([dec('Paint', '2026-12-04', { bookId: SHOP.id })]),
];

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  delete (window as { matchMedia?: unknown }).matchMedia;
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

function open(seed = SEED, historyKey = 'k1') {
  const rendered = renderApp({ path: '/reports/monthly-ledger?month=2026-12', historyKey, seed });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

function ledger(): HTMLElement {
  const section = screen
    .getByRole('heading', { name: 'Monthly Notebook Ledger' })
    .closest('section');
  if (section === null) throw new Error('The ledger is missing');
  return section;
}

const heading = (count: string) =>
  screen.findByRole('heading', { name: `December 2026 Monthly Spending List (${count})` });

async function applyFilters(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Filters' }));
  await user.click(await screen.findByRole('checkbox', { name: 'Groceries' }));
  await user.click(screen.getByRole('checkbox', { name: 'Cash' }));
  await user.click(screen.getByRole('button', { name: 'Apply' }));
}

describe('Monthly Ledger Book and Filters', () => {
  it('starts from the top bar Book, and a local switch leaves the top bar alone', async () => {
    act(() => {
      useBookScopeStore.setState({ scope: HOME });
    });
    const { user } = open();
    await heading('7 entries');
    expect(screen.queryByText('Paint')).toBeNull();
    await user.click(within(ledger()).getByRole('radio', { name: 'All Books' }));
    expect(await screen.findByText('Paint')).toBeInTheDocument();
    await heading('8 entries');
    expect(useBookScopeStore.getState().scope).toEqual(HOME);
  });

  it('offers a dropdown when there are several business Books', async () => {
    const { user } = open([...SEED, ...bookSeed([FARM])]);
    await heading('8 entries');
    await user.click(within(ledger()).getByRole('radio', { name: /Beta Shop|Business/ }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();
  });

  it('counts the filters, and narrows the list and the totals together', async () => {
    const { user } = open();
    await heading('8 entries');
    await applyFilters(user);
    expect(await screen.findByRole('button', { name: 'Filters (2)' })).toBeInTheDocument();
    await heading('3 entries');
    const summary = await screen.findByRole('group', { name: 'Summary' });
    await waitFor(() => {
      expect(summary.textContent).not.toMatch(/USD/);
    });
    expect(screen.queryByText('Dollar')).toBeNull();
    expect(screen.getByText('Coffee')).toBeInTheDocument();
  });

  it('keeps Book and Filters after leaving the ledger and coming back', async () => {
    const { user, router } = open();
    await heading('8 entries');
    await user.click(within(ledger()).getByRole('radio', { name: 'Home' }));
    await heading('7 entries');
    await applyFilters(user);
    await heading('2 entries');
    await act(async () => {
      await router.navigate('/entries');
    });
    await act(async () => {
      await router.navigate(-1);
    });
    await heading('2 entries');
    expect(screen.getByRole('button', { name: 'Filters (2)' })).toBeInTheDocument();
    expect(within(ledger()).getByRole('radio', { name: 'Home' })).toBeChecked();
  });

  it('counts only stored filters whose ids still exist', async () => {
    window.sessionStorage.setItem(
      'reports-ledger:k1',
      JSON.stringify({
        scope: null,
        panel: `account=${DEFAULT_ACCOUNT_ID}&category=gone`,
        minAmount: '',
        maxAmount: '',
      }),
    );
    open();
    expect(await screen.findByRole('button', { name: 'Filters (1)' })).toBeInTheDocument();
    // The gone Category is dropped, so the Cash filter alone narrows the list.
    await heading('6 entries');
    expect(screen.queryByText('Dollar')).toBeNull();
  });

  it('falls back to the top bar Book when the stored one was deleted', async () => {
    window.sessionStorage.setItem(
      'reports-ledger:k1',
      JSON.stringify({
        scope: { kind: 'one', bookId: 'gone' },
        panel: '',
        minAmount: '',
        maxAmount: '',
      }),
    );
    act(() => {
      useBookScopeStore.setState({ scope: HOME });
    });
    open();
    await heading('7 entries');
    const group = within(ledger()).getByRole('radiogroup', { name: 'Book' });
    expect(within(group).getByRole('radio', { name: 'Home' })).toBeChecked();
    expect(screen.queryByText('Paint')).toBeNull();
  });
});
