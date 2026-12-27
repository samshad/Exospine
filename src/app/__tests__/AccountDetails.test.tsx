import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { moneyText } from '@/test/money-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

function account(id: string, name: string, closed = false): Statement {
  return accountStatement(testAccount({ id: id as AccountId, name, isClosed: closed }));
}

interface Row {
  id: string;
  amount: number;
  date: string;
  out?: boolean;
  category?: string | null;
  kind?: 'standard' | 'balance-correction';
}

function rows(accountId: string, list: readonly Row[]): Statement[] {
  return entrySeed(
    list.map((r) =>
      testEntry({
        id: r.id as EntryId,
        accountId: accountId as AccountId,
        amount: r.amount as MinorUnits,
        occurredOn: r.date as CivilDate,
        direction: r.out === false ? 'inflow' : 'outflow',
        categoryId: (r.category === undefined ? 'cat-groceries' : r.category) as CategoryId | null,
        kind: r.kind ?? 'standard',
      }),
    ),
  );
}

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Account details', () => {
  it('opens from a card and shows the balance, totals and Categories for this month', async () => {
    renderApp({
      path: '/accounts',
      seed: [
        ...ONBOARDED,
        account('chq', 'Chequing'),
        ...rows('chq', [
          { id: 'a', amount: 30000, date: '2026-12-02', out: false, category: 'cat-salary' },
          { id: 'b', amount: 6000, date: '2026-12-03' },
          { id: 'c', amount: 2000, date: '2026-12-04', category: 'cat-transport' },
          { id: 'd', amount: 500, date: '2026-12-05', category: null, kind: 'balance-correction' },
          {
            id: 'e',
            amount: 100,
            date: '2026-12-06',
            out: false,
            category: null,
            kind: 'balance-correction',
          },
          { id: 'f', amount: 1000, date: '2026-11-20' },
        ]),
      ],
    });
    const card = (await screen.findByRole('heading', { name: 'Chequing' })).closest('li');
    if (card === null) throw new Error('card not found');
    await userEvent.click(within(card).getByRole('link', { name: 'Details' }));
    expect(await screen.findByRole('heading', { name: 'Chequing', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Account')).toBeInTheDocument();
    expect(screen.getByText('Dec 2026')).toBeInTheDocument();
    expect(screen.getByText('Balance')).toBeInTheDocument();
    // 30000 + 100 - 6000 - 2000 - 500 - 1000 = 20600
    expect(screen.getByText('$206.00 CAD')).toBeInTheDocument();

    const income = (await screen.findByText('Income', { selector: 'dt' })).parentElement;
    if (income === null) throw new Error('missing');
    expect(within(income).getByText('$300.00 CAD')).toBeInTheDocument();
    const expense = screen.getByText('Expense', { selector: 'dt' }).parentElement;
    if (expense === null) throw new Error('missing');
    expect(within(expense).getByText(moneyText('−$80.00 CAD'))).toBeInTheDocument();
    const net = screen.getByText('Net', { selector: 'dt' }).parentElement;
    if (net === null) throw new Error('missing');
    expect(within(net).getByText('$220.00 CAD')).toBeInTheDocument();
    const corrections = screen.getByText('Balance corrections').parentElement;
    if (corrections === null) throw new Error('missing');
    expect(corrections).toHaveTextContent(moneyText('In $1.00 CAD · Out −$5.00 CAD'));

    const categoriesRegion = screen.getByRole('region', { name: 'Categories' });
    expect(
      within(categoriesRegion).getByRole('heading', { name: 'Categories' }),
    ).toBeInTheDocument();
    const list = within(categoriesRegion).getByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText('Groceries')).toBeInTheDocument();
    expect(within(list).getByText('75%')).toBeInTheDocument();
    expect(within(list).getByText('25%')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Income' }));
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('steps Months and Years, stops at the current period and has no arrows for All time', async () => {
    renderApp({
      path: '/accounts/chq',
      seed: [
        ...ONBOARDED,
        account('chq', 'Chequing'),
        ...rows('chq', [
          { id: 'a', amount: 6000, date: '2026-12-03' },
          { id: 'b', amount: 1000, date: '2026-11-20' },
          { id: 'c', amount: 4000, date: '2025-03-01' },
        ]),
      ],
    });
    await screen.findByText('Dec 2026');
    expect(screen.getByRole('button', { name: 'Next month' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(screen.getByText('Nov 2026')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next month' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect((await screen.findAllByText(moneyText('−$10.00 CAD'))).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByText('Dec 2026')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Year' }));
    expect(screen.getByText('2026')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next year' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Previous year' }));
    expect(screen.getByText('2025')).toBeInTheDocument();
    const categoriesRegion = screen.getByRole('region', { name: 'Categories' });
    expect(await within(categoriesRegion).findByText('Groceries')).toBeInTheDocument();
    expect(within(categoriesRegion).getByText('100%')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'All time' }));
    expect(screen.getByText('All time', { selector: 'span' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Previous/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Next/ })).not.toBeInTheDocument();
    const expense = (await screen.findByText('Expense', { selector: 'dt' })).parentElement;
    if (expense === null) throw new Error('missing');
    expect(within(expense).getByText(moneyText('−$110.00 CAD'))).toBeInTheDocument();
  });

  it('lists a Category whose Refunds are larger, so the list adds up to Expense (#747)', async () => {
    renderApp({
      path: '/accounts/chq',
      seed: [
        ...ONBOARDED,
        account('chq', 'Chequing'),
        ...rows('chq', [
          { id: 'bought', amount: 5000, date: '2026-12-02', category: 'cat-shopping' },
          {
            id: 'coat',
            amount: 20000,
            date: '2026-12-03',
            out: false,
            category: 'cat-shopping',
          },
          { id: 'food', amount: 10000, date: '2026-12-04' },
        ]),
      ],
    });
    const region = await screen.findByRole('region', { name: 'Categories' });
    const shopping = await within(region).findByRole('button', { name: /Shopping/ });
    const items = within(region).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(moneyText('−$100.00 CAD'));
    expect(items[0]).toHaveTextContent('100%');
    expect(shopping).toHaveTextContent('$150.00 CAD');
    expect(shopping).not.toHaveTextContent(moneyText('−$150.00'));
    expect(shopping).toHaveTextContent('0%');
    // -100.00 + 150.00 is the +50.00 shown as Expense.
    const expense = screen.getByText('Expense', { selector: 'dt' }).parentElement;
    expect(expense).toHaveTextContent('$50.00 CAD');
    expect(screen.queryByText('No spending in this period')).not.toBeInTheDocument();

    await userEvent.click(shopping);
    expect(shopping).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => {
      expect(screen.queryByText('food')).not.toBeInTheDocument();
    });
  });

  it('shows the empty Category texts', async () => {
    renderApp({ path: '/accounts/chq', seed: [...ONBOARDED, account('chq', 'Chequing')] });
    expect(await screen.findByText('No spending in this period')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Income' }));
    expect(screen.getByText('No income in this period')).toBeInTheDocument();
  });

  it('shows the Default Account note and opens the editor from "Edit account"', async () => {
    const { router } = renderApp({ path: '/accounts/default', seed: ONBOARDED });
    expect(
      await screen.findByText("Cash is your built-in account and can't be closed or deleted."),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New Entry' })).toHaveAttribute(
      'href',
      '/entries/new?account=default',
    );
    await userEvent.click(screen.getByRole('link', { name: 'Edit account' }));
    expect(await screen.findByRole('dialog', { name: 'Edit account' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/accounts/default/edit');
    expect(
      screen.getByRole('heading', { name: 'Cash', level: 1, hidden: true }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(router.state.location.pathname).toBe('/accounts/default');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows a Closed Account read-only with only "Account info"', async () => {
    renderApp({
      path: '/accounts',
      seed: [...ONBOARDED, account('old', 'Old card', true)],
    });
    const card = (await screen.findByRole('heading', { name: 'Old card' })).closest('li');
    if (card === null) throw new Error('card not found');
    await userEvent.click(within(card).getByRole('link', { name: 'Details' }));
    expect(await screen.findByRole('heading', { name: 'Old card', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New Entry' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Transfer' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit account' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Account info' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Year ledger' })).toHaveAttribute(
      'href',
      '/accounts/old/year-ledger',
    );
    expect(screen.queryByText(/built-in account/)).not.toBeInTheDocument();
  });

  it('says so for an unknown account and links back to the list', async () => {
    renderApp({ path: '/accounts/nope', seed: ONBOARDED });
    expect(await screen.findByText('Could not open the account.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Back to accounts' }));
    expect(await screen.findByRole('heading', { name: 'Accounts' })).toBeInTheDocument();
  });

  it('links "Transfer" on open Account details to /entries/new?mode=transfer&from=<id>', async () => {
    const { router } = renderApp({
      path: '/accounts/chq',
      seed: [...ONBOARDED, account('chq', 'Chequing')],
    });
    const transfer = await screen.findByRole('link', { name: 'Transfer' });
    expect(transfer).toHaveAttribute('href', '/entries/new?mode=transfer&from=chq');
    await userEvent.click(transfer);
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('combobox', { name: 'From' })).toHaveTextContent(
      'Chequing · CAD',
    );
    expect(router.state.location.pathname).toBe('/entries/new');
    expect(router.state.location.search).toBe('?mode=transfer&from=chq');
  });

  it('keeps a picked period when Edit account opens and closes', async () => {
    const { router } = renderApp({
      path: '/accounts/chq',
      seed: [...ONBOARDED, account('chq', 'Chequing')],
    });
    await screen.findByText('Dec 2026');
    await userEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(router.state.location.search).toBe('?period=2026-11');
    await userEvent.click(screen.getByRole('link', { name: 'Edit account' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit account' });
    expect(screen.getAllByText('Nov 2026').length).toBeGreaterThan(0);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(router.state.location.pathname).toBe('/accounts/chq');
    expect(router.state.location.search).toBe('?period=2026-11');
    expect(screen.getByText('Nov 2026')).toBeInTheDocument();
  });

  it('keeps a picked period after New Entry closes and on reload', async () => {
    const seed = [...ONBOARDED, account('chq', 'Chequing')];
    const first = renderApp({ path: '/accounts/chq', seed });
    await screen.findByText('Dec 2026');
    await userEvent.click(screen.getByRole('tab', { name: 'Year' }));
    expect(first.router.state.location.search).toBe('?period=2026');
    await userEvent.click(screen.getByRole('link', { name: 'New Entry' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(first.router.state.location.pathname).toBe('/accounts/chq');
    expect(screen.getByRole('tab', { name: 'Year' })).toHaveAttribute('aria-selected', 'true');
    first.unmount();

    renderApp({ path: '/accounts/chq?period=2025-03', seed });
    expect(await screen.findByText('Mar 2025')).toBeInTheDocument();
  });

  it('says the Account could not load and shows it after Retry', async () => {
    const controlled = controlledStart([...ONBOARDED, account('chq', 'Chequing')]);
    controlled.control.failReads = /FROM accounts/;
    renderApp({ path: '/accounts/chq', start: controlled.start });
    expect(await screen.findByText('Could not load this Account.')).toBeInTheDocument();
    expect(screen.queryByText('Could not open the account.')).not.toBeInTheDocument();
    controlled.control.failReads = null;
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    });
    expect(await screen.findByRole('heading', { name: 'Chequing', level: 1 })).toBeInTheDocument();
    expect(screen.queryByText('Could not load this Account.')).not.toBeInTheDocument();
  });

  it('keeps the Account header when its Entries could not load, and shows them after Retry', async () => {
    const controlled = controlledStart([
      ...ONBOARDED,
      account('chq', 'Chequing'),
      ...rows('chq', [{ id: 'e1', amount: 1200, date: '2026-12-10' }]),
    ]);
    controlled.control.failReads = /FROM entries e /;
    renderApp({ path: '/accounts/chq', start: controlled.start });
    expect(await screen.findByText('Could not load this Account.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Chequing', level: 1 })).toBeInTheDocument();
    controlled.control.failReads = null;
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    });
    await waitFor(() => {
      expect(screen.queryByText('Could not load this Account.')).not.toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { name: 'Chequing', level: 1 })).toBeInTheDocument();
    const expense = (await screen.findByText('Expense', { selector: 'dt' })).parentElement;
    if (expense === null) throw new Error('expense not found');
    expect(within(expense).getByText(moneyText('−$12.00 CAD'))).toBeInTheDocument();
  });
});
