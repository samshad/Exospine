import type { Statement } from '@/db';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import {
  type AccountId,
  buildDeleteBundle,
  type BudgetId,
  type CurrencyCode,
  type EntryId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

function account(
  id: string,
  name: string,
  colour: number | null,
  closed = false,
  currency = 'CAD',
): Statement {
  return accountStatement(
    testAccount({
      id: id as AccountId,
      name,
      colour,
      isClosed: closed,
      currency: currency as CurrencyCode,
    }),
  );
}

async function openAdd(seed: readonly Statement[] = []) {
  const rendered = renderApp({ path: '/accounts', seed: [...ONBOARDED, ...seed] });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await user.click(await screen.findByRole('link', { name: 'Add Account' }));
  const dialog = await screen.findByRole('dialog', { name: 'Add account' });
  return { ...rendered, user, dialog };
}

const BUSINESS_BOOK: Statement = {
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('biz', 'Acme', 'business', 0, 0)`,
};

const ARCHIVED_BUSINESS_BOOK: Statement = {
  sql: `INSERT INTO books (id, name, kind, is_archived, created_at, updated_at)
    VALUES ('biz-old', 'Old Co', 'business', 1, 0, 0)`,
};

describe('Add Account', () => {
  it('offers the Main Currency first, then the Account currencies A to Z, then the rest', async () => {
    const { user, dialog } = await openAdd([
      account('acct-usd', 'US', null, false, 'USD'),
      account('acct-eur', 'Euro', null, false, 'EUR'),
    ]);
    const names = () =>
      within(dialog)
        .getAllByRole('radio')
        .map((radio) => radio.closest('label')?.textContent.slice(0, 3));
    expect(names().slice(0, 5)).toEqual(['CAD', 'EUR', 'USD', 'AED', 'AFN']);
    await user.type(within(dialog).getByLabelText('Search currencies'), 'o');
    expect(names().slice(0, 3)).toEqual(['CAD', 'EUR', 'USD']);
  });

  it('saves a new Account and shows its card', async () => {
    const { user, dialog, router } = await openAdd();
    await user.type(within(dialog).getByLabelText('Name'), 'Travel card');
    await user.click(within(dialog).getByRole('button', { name: 'Blue' }));
    await user.type(within(dialog).getByLabelText('Last 4 digits'), '4321');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('heading', { name: 'Travel card' })).toBeInTheDocument();
    expect(screen.getByText('•••• 4321')).toBeInTheDocument();
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/accounts');
    expect(screen.queryByRole('dialog', { name: 'Add account' })).not.toBeInTheDocument();
  });

  it('shows errors under the fields and focuses the first bad one', async () => {
    const { user, dialog } = await openAdd();
    await user.type(within(dialog).getByLabelText('Last 4 digits'), '12');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('Enter a name for the account.')).toBeInTheDocument();
    expect(
      within(dialog).getByText('Enter the last 4 digits, or leave it empty.'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Name')).toHaveFocus();
    });
  });

  it('saves a custom colour and shows it on the card', async () => {
    const { user, dialog } = await openAdd();
    await user.type(within(dialog).getByLabelText('Name'), 'Pink');
    fireEvent.change(within(dialog).getByLabelText('Custom colour'), {
      target: { value: '#ff00aa' },
    });
    expect(within(dialog).getByRole('button', { name: 'Custom' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const heading = await screen.findByRole('heading', { name: 'Pink' });
    const dot = heading.parentElement?.querySelector<HTMLElement>('span[aria-hidden]');
    expect(dot?.style.backgroundColor).toBe('rgb(255, 0, 170)');
  });

  it('asks before adding a duplicate name and currency, then adds anyway', async () => {
    const { user, dialog } = await openAdd();
    await user.type(within(dialog).getByLabelText('Name'), 'cash');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const prompt = await screen.findByRole('dialog', {
      name: 'You already have cash in CAD. Add another?',
    });
    await user.click(within(prompt).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: /You already have/ })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: /You already have/ })).getByRole('button', {
        name: 'Add anyway',
      }),
    );
    await waitFor(() => {
      expect(screen.getAllByRole('heading', { name: /^cash$/i })).toHaveLength(2);
    });
  });

  it('asks before discarding unsaved changes', async () => {
    const { user, dialog } = await openAdd();
    await user.type(within(dialog).getByLabelText('Name'), 'x');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    const prompt = await screen.findByRole('dialog', { name: 'Discard changes?' });
    expect(
      within(prompt).getByText('You have unsaved changes in this account.'),
    ).toBeInTheDocument();
    await user.click(within(prompt).getByRole('button', { name: 'Discard' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Add account' })).not.toBeInTheDocument();
    });
  });
});

describe('Edit account', () => {
  it('renames an Account without a duplicate prompt for its own name', async () => {
    renderApp({ path: '/accounts/default/edit', seed: ONBOARDED });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await screen.findByRole('dialog', { name: 'Edit account' });
    const name = await within(dialog).findByLabelText('Name');
    expect(name).toHaveValue('Cash');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit account' })).not.toBeInTheDocument();
    });
  });

  it('asks before a rename that duplicates another open Account', async () => {
    renderApp({
      path: '/accounts/odd/edit',
      seed: [...ONBOARDED, account('odd', 'Odd', null)],
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await screen.findByRole('dialog', { name: 'Edit account' });
    const name = await within(dialog).findByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'cash');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByRole('dialog', { name: 'You already have cash in CAD. Add another?' }),
    ).toBeInTheDocument();
  });

  it('locks the currency on a used Account and says why', async () => {
    const entries = entrySeed([
      testEntry({
        id: 'e1' as EntryId,
        accountId: 'default' as AccountId,
        amount: 100 as MinorUnits,
        direction: 'inflow',
        categoryId: null,
      }),
    ]);
    renderApp({ path: '/accounts/default/edit', seed: [...ONBOARDED, ...entries] });
    const dialog = await screen.findByRole('dialog', { name: 'Edit account' });
    expect(
      await within(dialog).findByText(
        "Currency can't change once the account is used. Close it and add a new one.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Search currencies')).not.toBeInTheDocument();
  });

  it('locks the currency when only Recently Deleted items reference the Account', async () => {
    const entry = testEntry({
      id: 'e1' as EntryId,
      accountId: 'odd' as AccountId,
      amount: 100 as MinorUnits,
      direction: 'inflow',
      categoryId: null,
    });
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry, categoryName: null }],
      utcMillis(new Date('2026-12-12T15:00:00Z').getTime()),
      'g1',
    );
    renderApp({
      path: '/accounts/odd/edit',
      seed: [...ONBOARDED, account('odd', 'Odd', null), ...deleteBundleStatements(bundle)],
    });
    const dialog = await screen.findByRole('dialog', { name: 'Edit account' });
    expect(
      await within(dialog).findByText(
        "Currency can't change once the account is used. Close it and add a new one.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Search currencies')).not.toBeInTheDocument();
  });

  it('locks the currency when only a Budget names the Account', async () => {
    renderApp({
      path: '/accounts/odd/edit',
      seed: [
        ...ONBOARDED,
        account('odd', 'Odd', null),
        budgetStatement(testBudget({ id: 'b1' as BudgetId, accountIds: ['odd' as AccountId] })),
      ],
    });
    const dialog = await screen.findByRole('dialog', { name: 'Edit account' });
    expect(
      await within(dialog).findByText(
        "Currency can't change once the account is used. Close it and add a new one.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Search currencies')).not.toBeInTheDocument();
  });

  it('shows a stored non-preset colour as Custom', async () => {
    renderApp({
      path: '/accounts/odd/edit',
      seed: [...ONBOARDED, account('odd', 'Odd', 0xff123456)],
    });
    const dialog = await screen.findByRole('dialog', { name: 'Edit account' });
    expect(await within(dialog).findByRole('button', { name: 'Custom' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('opens a Closed Account as read-only Account info with only Close', async () => {
    renderApp({
      path: '/accounts/old/edit',
      seed: [...ONBOARDED, account('old', 'Old card', null, true)],
    });
    const dialog = await screen.findByRole('dialog', { name: 'Account info' });
    expect(await within(dialog).findByLabelText('Name')).toBeDisabled();
    expect(within(dialog).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole('button', { name: 'Close' })).toHaveLength(1);
  });

  it('hides Default book when no active Business Book exists', async () => {
    const { dialog } = await openAdd([ARCHIVED_BUSINESS_BOOK]);
    expect(within(dialog).queryByText('Default book')).not.toBeInTheDocument();
  });

  it('shows Default book when an active Business Book exists, defaults to Follow current book, and persists defaultBookId', async () => {
    const { user, dialog } = await openAdd([BUSINESS_BOOK]);
    const bookSelect = within(dialog).getByRole('combobox', { name: 'Default book' });
    expect(bookSelect).toHaveTextContent('Follow current book');

    await user.type(within(dialog).getByLabelText('Name'), 'Business Chequing');
    await user.click(bookSelect);
    await user.click(await screen.findByRole('option', { name: 'Acme' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    const card = (await screen.findByRole('heading', { name: 'Business Chequing' })).closest('li');
    if (card === null) throw new Error('card not found');
    expect(within(card).getByText('Acme')).toBeInTheDocument();

    await user.click(within(card).getByRole('link', { name: 'Edit' }));
    const editDialog = await screen.findByRole('dialog', { name: 'Edit account' });
    expect(within(editDialog).getByRole('combobox', { name: 'Default book' })).toHaveTextContent(
      'Acme',
    );
  });
});
