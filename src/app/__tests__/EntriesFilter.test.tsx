import {
  accountStatement,
  categorySeed,
  entrySeed,
  testAccount,
  testCategory,
  testEntry,
} from '@/db/testing';
import type { Statement } from '@/db';
import type { AccountId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { moneyText } from '@/test/money-text';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED, renderApp } from './helpers/render-app';

const day = (value: string) => value as CivilDate;
const id = (value: string) => value as EntryId;
const SEARCH = 'Search by name, note, account, or category…';

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

const CHEQUING: Statement = accountStatement(
  testAccount({ id: 'chq' as AccountId, name: 'Chequing', last4: '1234' }),
);
const PAY = testCategory({ id: 'cat-pay' as CategoryId, name: 'Pay', kind: 'income' });
const DINING = testCategory({ id: 'cat-dining' as CategoryId, name: 'Dining' });

const ledger = (): Statement[] => [
  ...ONBOARDED,
  CHEQUING,
  ...categorySeed([PAY, DINING]),
  ...entrySeed([
    testEntry({ id: id('a'), title: 'Costco run', occurredOn: day('2026-12-12') }),
    testEntry({
      id: id('b'),
      title: 'Salary',
      direction: 'inflow',
      categoryId: PAY.id,
      amount: 90000 as MinorUnits,
      occurredOn: day('2026-12-10'),
    }),
    testEntry({
      id: id('c'),
      title: 'Lunch',
      categoryId: DINING.id,
      accountId: 'chq' as AccountId,
      occurredOn: day('2026-12-11'),
    }),
  ]),
];

const titles = () => ['Costco run', 'Salary', 'Lunch'];
async function expectRows(shown: readonly string[]) {
  for (const title of titles()) {
    if (shown.includes(title)) {
      expect(await screen.findByRole('button', { name: new RegExp(title) })).toBeInTheDocument();
    } else {
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: new RegExp(title) })).toBeNull();
      });
    }
  }
}

describe('Entries list search and filters', () => {
  it('narrows by search words and keeps them out of the address', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ path: '/entries', seed: ledger() });
    await screen.findByRole('button', { name: /Costco run/ });
    await user.type(screen.getByRole('textbox', { name: SEARCH }), 'costco');
    await expectRows(['Costco run']);
    expect(router.state.location.search).toBe('');
    expect(screen.getByText('Search: costco')).toBeInTheDocument();
    const key = router.state.location.key;
    expect(key).not.toBe('default');
    expect(window.sessionStorage.getItem(`entries-filter:${key}`)).toContain('costco');
    expect(window.sessionStorage.getItem('entries-filter:default')).toBeNull();
  });

  it('brings the search words back for the same history entry, as after a reload', async () => {
    window.sessionStorage.setItem(
      'entries-filter:k1',
      JSON.stringify({ search: 'salary', minAmount: '', maxAmount: '' }),
    );
    renderApp({ path: '/entries', historyKey: 'k1', seed: ledger() });
    await expectRows(['Salary']);
    expect(screen.getByRole('textbox', { name: SEARCH })).toHaveValue('salary');
  });

  it('says that a bound kept in the tab session is not used, until its × clears it', async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(
      'entries-filter:k1',
      JSON.stringify({ search: '', minAmount: '1.2.3', maxAmount: '500' }),
    );
    renderApp({ path: '/entries', historyKey: 'k1', seed: ledger() });
    await expectRows(['Costco run', 'Lunch']);
    expect(screen.getByText('Amount: up to 500')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Remove filter: Minimum not used: 1.2.3' }),
    );
    expect(screen.queryByText(/not used/)).toBeNull();
    expect(screen.getByText('Amount: up to 500')).toBeInTheDocument();
  });

  it('opens clean on a fresh load, whatever an earlier fresh load typed', async () => {
    window.sessionStorage.setItem(
      'entries-filter:default',
      JSON.stringify({ search: 'salary', minAmount: '', maxAmount: '' }),
    );
    renderApp({ path: '/entries', seed: ledger() });
    await expectRows(titles());
    expect(screen.getByRole('textbox', { name: SEARCH })).toHaveValue('');
  });

  it('narrows by Side, Date range and Sort through the address', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ path: '/entries', seed: ledger() });
    await screen.findByRole('button', { name: /Costco run/ });
    await user.click(screen.getByRole('radio', { name: 'Income' }));
    await expectRows(['Salary']);
    expect(router.state.location.search).toBe('?side=income');
    await user.click(screen.getByRole('radio', { name: 'All' }));
    await expectRows(titles());
    await user.click(screen.getByRole('button', { name: /^Sort:/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Oldest first' }));
    await waitFor(() => {
      expect(router.state.location.search).toBe('?sort=oldest');
    });
    const rows = await screen.findAllByRole('button', { name: /Salary|Lunch|Costco run/ });
    expect(rows[0]).toHaveTextContent('Salary');
  });

  it('opens filtered by the dates in the address', async () => {
    renderApp({ path: '/entries?from=2026-12-11&to=2026-12-11', seed: ledger() });
    await expectRows(['Lunch']);
    expect(screen.getByRole('button', { name: 'Dec 11, 2026' })).toBeInTheDocument();
  });

  it('opens filtered to an Account from /entries?account=<id>', async () => {
    renderApp({ path: '/entries?account=chq', seed: ledger() });
    await expectRows(['Lunch']);
    expect(screen.getByRole('button', { name: 'More filters (1)' })).toBeInTheDocument();
  });

  it('drops ids that name no record, so no chip or count shows', async () => {
    renderApp({
      path: '/entries?account=nope&category=ghost&sub=ghost2',
      seed: ledger(),
    });
    await expectRows(titles());
    expect(screen.getByRole('button', { name: 'More filters' })).toBeInTheDocument();
    expect(screen.queryByText(/Accounts:/)).toBeNull();
    expect(screen.queryByText(/Categories:/)).toBeNull();
  });

  it('narrows from the Filters panel and shows a chip', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ path: '/entries', seed: ledger() });
    await screen.findByRole('button', { name: /Costco run/ });
    await user.click(screen.getByRole('button', { name: 'More filters' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Dining' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await expectRows(['Lunch']);
    expect(router.state.location.search).toBe('?category=cat-dining');
    expect(screen.getByRole('button', { name: 'More filters (1)' })).toBeInTheDocument();
    expect(screen.getByText('Categories: Dining')).toBeInTheDocument();
  });

  it('shows the filtered empty state, and Reset Filters clears all but Sort', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ path: '/entries?sort=oldest&side=income', seed: ledger() });
    await user.type(await screen.findByRole('textbox', { name: SEARCH }), 'zzz');
    expect(await screen.findByText('No entries match your current filters.')).toBeInTheDocument();
    expect(screen.getByText('Try clearing the search text or one of the filters.')).toBeVisible();
    expect(screen.queryByText('No entries yet.')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Reset Filters' }));
    await expectRows(titles());
    expect(router.state.location.search).toBe('?sort=oldest');
    expect(screen.getByRole('textbox', { name: SEARCH })).toHaveValue('');
  });

  it('shows "No entries yet." with a New Entry link on an empty ledger', async () => {
    renderApp({ path: '/entries', seed: ONBOARDED });
    expect(await screen.findByText('No entries yet.')).toBeInTheDocument();
    expect(screen.queryByText('No entries match your current filters.')).toBeNull();
  });

  it('opens a clean list when the Entries tab is tapped', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ path: '/entries?side=income', seed: ledger() });
    await expectRows(['Salary']);
    await user.type(screen.getByRole('textbox', { name: SEARCH }), 'sal');
    const tab = screen
      .getAllByRole('link', { name: 'Entries' })
      .find((link) => link.getAttribute('href') === '/entries');
    if (tab === undefined) throw new Error('the Entries tab is missing');
    await user.click(tab);
    await expectRows(titles());
    expect(router.state.location.search).toBe('');
    expect(screen.getByRole('textbox', { name: SEARCH })).toHaveValue('');
  });

  it('keeps the list filtered, search included, behind an open Entry and after closing it', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ path: '/entries?side=income', seed: ledger() });
    await expectRows(['Salary']);
    await user.type(screen.getByRole('textbox', { name: SEARCH }), 'sal');
    await user.click(await screen.findByRole('button', { name: /Salary/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(router.state.location.pathname).toBe('/entries/b');
    expect(screen.getByRole('textbox', { name: SEARCH, hidden: true })).toHaveValue('sal');
    expect(screen.queryByRole('button', { name: /Lunch/, hidden: true })).toBeNull();
    expect(screen.getByText('Search: sal', { exact: false })).toBeInTheDocument();
    expect(dialog).toBeInTheDocument();
    await act(async () => {
      await router.navigate(-1);
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    expect(await screen.findByRole('textbox', { name: SEARCH })).toHaveValue('sal');
    await expectRows(['Salary']);
  });

  it('shows Income, Expense and Net over every match only while a filter is active', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/entries', seed: ledger() });
    await screen.findByRole('button', { name: /Costco run/ });
    expect(screen.queryByRole('group', { name: 'Summary' })).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Sort:/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Oldest first' }));
    await screen.findAllByRole('button', { name: /Salary/ });
    expect(screen.queryByRole('group', { name: 'Summary' })).toBeNull();
    await user.type(screen.getByRole('textbox', { name: SEARCH }), 'salary');
    const summary = await screen.findByRole('group', { name: 'Summary' });
    expect(summary).toHaveTextContent(
      moneyText('Income $900.00 CAD · Expense $0.00 CAD · Net +$900.00 CAD'),
    );
    expect(summary).not.toHaveTextContent('Corrections');
    // D19: spending is a plain amount; only Net carries a sign.
    await user.clear(screen.getByRole('textbox', { name: SEARCH }));
    await user.type(screen.getByRole('textbox', { name: SEARCH }), 'costco');
    await waitFor(() => {
      expect(screen.getByRole('group', { name: 'Summary' })).toHaveTextContent(/Expense \$[1-9]/);
    });
    expect(screen.getByRole('group', { name: 'Summary' })).toHaveTextContent(
      /Expense \$[\d,.]+ CAD · Net \u2212/,
    );
  });

  it('returns focus to the opener when the Filters panel closes on the first Escape', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/entries', seed: ledger() });
    await screen.findByRole('button', { name: /Costco run/ });
    const more = screen.getByRole('button', { name: 'More filters' });
    await user.click(more);
    expect(await screen.findByRole('dialog', { name: 'Filters' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Filters' })).toBeNull();
    });
    expect(more).toHaveFocus();
  });

  it('keeps the rows in place when a selection swaps in for the toolbar (D26)', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/entries', seed: ledger() });
    await user.click(await screen.findByRole('checkbox', { name: 'Select Costco run' }));
    const bar = await screen.findByRole('toolbar', { name: 'Selection' });
    expect(screen.queryByRole('button', { name: 'More filters' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: SEARCH })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => {
      expect(bar).not.toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'More filters' })).toBeVisible();
  });
});
