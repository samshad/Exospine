import type { Statement } from '@/db';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import {
  type AccountId,
  buildDeleteBundle,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type EntryId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

function account(
  id: string,
  name: string,
  closed = false,
  currency = 'CAD',
  last4: string | null = null,
): Statement {
  return accountStatement(
    testAccount({
      id: id as AccountId,
      name,
      isClosed: closed,
      currency: currency as CurrencyCode,
      last4,
    }),
  );
}

function primaryPref(accountId: string): Statement {
  return {
    sql: 'INSERT INTO device_preferences (key, value) VALUES (?, ?)',
    params: ['primaryAccountId', accountId],
  };
}

function binEntry(id: string, accountId: string, deletedAt: number): readonly Statement[] {
  const entry = testEntry({
    id: id as EntryId,
    accountId: accountId as AccountId,
    amount: 1500 as MinorUnits,
    occurredOn: '2026-12-10' as CivilDate,
    direction: 'outflow',
    categoryId: 'cat-groceries' as CategoryId,
  });
  const bundle = buildDeleteBundle(
    [{ type: 'entry', entry, categoryName: 'Groceries' }],
    utcMillis(deletedAt),
    `grp-${id}`,
  );
  return [...entrySeed([entry]), ...deleteBundleStatements(bundle)];
}

const NOW = Date.UTC(2026, 11, 12, 15, 0, 0);

beforeEach(() => {
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Accounts — Instant Delete, "Why can\'t I delete?" & Purge', () => {
  it('deletes an unused open non-Default Account immediately with replace: true, moves Primary to Default, and restores both on 5s Undo after unmount', async () => {
    const { router } = renderApp({
      path: '/accounts/travel',
      seed: [...ONBOARDED, account('travel', 'Travel'), primaryPref('travel')],
    });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Travel', level: 1 });

    await user.click(await screen.findByRole('button', { name: 'Delete' }));

    // Acts immediately without a confirm dialog and replaces history at /accounts.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/accounts');
    });
    expect(router.state.historyAction).toBe('REPLACE');

    expect(await screen.findByText('Account deleted')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Travel' })).not.toBeInTheDocument();
    const cashCard = (await screen.findByRole('heading', { name: 'Cash' })).closest('li');
    if (cashCard === null) throw new Error('Cash card not found');
    expect(within(cashCard).getByText('Primary')).toBeInTheDocument();

    // Clicking Undo after AccountDetails unmounted restores both the Account and Primary.
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    const travelCard = (await screen.findByRole('heading', { name: 'Travel' })).closest('li');
    if (travelCard === null) throw new Error('Travel card not found');
    expect(within(travelCard).getByText('Primary')).toBeInTheDocument();
  });

  it('goes back to Accounts quietly, with no toast, when another tab already deleted the Account', async () => {
    const controlled = controlledStart([...ONBOARDED, account('travel', 'Travel')]);
    const { router } = renderApp({ path: '/accounts/travel', start: controlled.start });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Travel', level: 1 });
    const delButton = await screen.findByRole('button', { name: 'Delete' });
    await controlled.write([{ sql: "DELETE FROM accounts WHERE id = 'travel'", params: [] }]);
    await user.click(delButton);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/accounts');
    });
    expect(screen.queryByText('Account deleted')).toBeNull();
    expect(screen.queryByText('Could not delete account')).toBeNull();
  });

  it('says the Undo failed and the account is in Recently Deleted when Undo is refused', async () => {
    const controlled = controlledStart([
      ...ONBOARDED,
      account('travel', 'Travel'),
      primaryPref('travel'),
    ]);
    renderApp({ path: '/accounts/travel', start: controlled.start });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Travel', level: 1 });
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Account deleted')).toBeInTheDocument();
    controlled.stop();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(
      await screen.findByText("Couldn't undo. The account is in Recently Deleted."),
    ).toBeInTheDocument();
  });

  it('opens "Why can\'t I delete?" with usage counts using "Recently Deleted" and offers ways forward', async () => {
    renderApp({
      path: '/accounts/travel',
      seed: [
        ...ONBOARDED,
        account('travel', 'Travel'),
        ...entrySeed([
          testEntry({
            id: 'e1' as EntryId,
            accountId: 'travel' as AccountId,
            amount: 2500 as MinorUnits,
            occurredOn: '2026-12-10' as CivilDate,
            direction: 'outflow',
            categoryId: 'cat-groceries' as CategoryId,
          }),
          testEntry({
            id: 'e2' as EntryId,
            accountId: 'travel' as AccountId,
            amount: 1000 as MinorUnits,
            occurredOn: '2026-12-11' as CivilDate,
            direction: 'outflow',
            categoryId: 'cat-transport' as CategoryId,
          }),
        ]),
        ...binEntry('d1', 'travel', NOW - 1000),
      ],
    });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Travel', level: 1 });

    await user.click(await screen.findByRole('button', { name: "Why can't I delete?" }));
    const dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Travel"' });
    expect(
      within(dialog).getByText('2 entries and 1 deleted entry in Recently Deleted use it.'),
    ).toBeInTheDocument();
    expect(dialog.textContent.toLowerCase()).not.toContain('bin');
    expect(within(dialog).getByRole('button', { name: 'Close account' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Merge into…' })).toBeInTheDocument();
    const showEntries = within(dialog).getByRole('link', { name: 'Show entries' });
    expect(showEntries).toHaveAttribute('href', '/entries?account=travel');
  });

  it('shows only-deleted wording + Transfer warning and purges directly via "Delete them for good" leaving "Delete" enabled', async () => {
    renderApp({
      path: '/accounts/travel',
      seed: [...ONBOARDED, account('travel', 'Travel'), ...binEntry('d1', 'travel', NOW - 1000)],
    });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Travel', level: 1 });

    await user.click(await screen.findByRole('button', { name: "Why can't I delete?" }));
    const dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Travel"' });
    expect(
      within(dialog).getByText('1 deleted entry is waiting in Recently Deleted.'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'Deleting them for good also removes any deleted transfer with another account, from both accounts.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: 'Show entries' })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Delete them for good' }));

    // Direct purge with no second confirmation dialog; stays on Details with "Delete" now enabled.
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Deleted entries removed')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Travel', level: 1 })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Delete' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: "Why can't I delete?" })).not.toBeInTheDocument();
  });

  it('navigates to /entries?account=<id> via "Show entries" and opens Close confirm via "Close account"', async () => {
    const { router } = renderApp({
      path: '/accounts/travel',
      seed: [
        ...ONBOARDED,
        account('travel', 'Travel'),
        ...entrySeed([
          testEntry({
            id: 'e1' as EntryId,
            accountId: 'travel' as AccountId,
            amount: 2500 as MinorUnits,
            occurredOn: '2026-12-10' as CivilDate,
            direction: 'outflow',
            categoryId: 'cat-groceries' as CategoryId,
          }),
        ]),
      ],
    });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Travel', level: 1 });

    await user.click(await screen.findByRole('button', { name: "Why can't I delete?" }));
    let dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Travel"' });
    await user.click(within(dialog).getByRole('button', { name: 'Close account' }));
    expect(await screen.findByRole('dialog', { name: 'Close "Travel"?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await user.click(screen.getByRole('button', { name: "Why can't I delete?" }));
    dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Travel"' });
    await user.click(within(dialog).getByRole('link', { name: 'Show entries' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
      expect(router.state.location.search).toBe('?account=travel');
    });
  });
});

function transferSeed(
  group: string,
  fromId: string,
  toId: string,
  amount: number,
  date: string,
): Statement[] {
  return entrySeed(
    testTransfer(group, fromId as AccountId, toId as AccountId, {
      amount: amount as MinorUnits,
      occurredOn: date as CivilDate,
    }),
  );
}

describe('Accounts — Merge picker, Transfer-removal confirm & post-merge navigation', () => {
  it('opens Merge picker listing only open same-currency Accounts', async () => {
    renderApp({
      path: '/accounts/travel',
      seed: [
        ...ONBOARDED,
        account('travel', 'Travel', false, 'CAD'),
        account('chequing', 'Chequing', false, 'CAD', '1234'),
        account('old-cad', 'Old CAD', true, 'CAD'),
        account('usd-card', 'USD Card', false, 'USD'),
      ],
    });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Travel', level: 1 });

    await user.click(await screen.findByRole('button', { name: 'Merge into…' }));
    const picker = await screen.findByRole('dialog', { name: 'Merge "Travel" into' });
    expect(within(picker).getByRole('button', { name: /Cash/ })).toBeInTheDocument();
    expect(within(picker).getByRole('button', { name: /Chequing/ })).toBeInTheDocument();
    expect(within(picker).getByText('•••• 1234')).toBeInTheDocument();
    expect(within(picker).queryByText('Travel')).not.toBeInTheDocument();
    expect(within(picker).queryByText('Old CAD')).not.toBeInTheDocument();
    expect(within(picker).queryByText('USD Card')).not.toBeInTheDocument();
  });

  it('shows empty state in Merge picker when no other open same-currency Account exists', async () => {
    renderApp({
      path: '/accounts/usd-card',
      seed: [
        ...ONBOARDED,
        account('usd-card', 'USD Card', false, 'USD'),
        account('usd-closed', 'Old USD', true, 'USD'),
      ],
    });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'USD Card', level: 1 });

    await user.click(await screen.findByRole('button', { name: 'Merge into…' }));
    const emptyPicker = await screen.findByRole('dialog', { name: 'Merge "USD Card" into' });
    expect(
      within(emptyPicker).getByText('No other open USD accounts to merge into.'),
    ).toBeInTheDocument();
  });

  it('merges via "Why can\'t I delete?" with Transfer count confirm, replace: true navigation, balance update, and Primary handoff', async () => {
    const { router } = renderApp({
      path: '/accounts/travel',
      seed: [
        ...ONBOARDED,
        account('travel', 'Travel', false, 'CAD'),
        primaryPref('travel'),
        ...entrySeed([
          testEntry({
            id: 'c1' as EntryId,
            accountId: 'default' as AccountId,
            direction: 'inflow',
            amount: 10000 as MinorUnits,
            occurredOn: '2026-12-09' as CivilDate,
            categoryId: 'cat-salary' as CategoryId,
          }),
          testEntry({
            id: 't1' as EntryId,
            accountId: 'travel' as AccountId,
            direction: 'outflow',
            amount: 2000 as MinorUnits,
            occurredOn: '2026-12-10' as CivilDate,
            categoryId: 'cat-groceries' as CategoryId,
          }),
        ]),
        ...transferSeed('tg1', 'travel', 'default', 1000, '2026-12-11'),
        ...transferSeed('tg2', 'travel', 'default', 500, '2026-12-12'),
      ],
    });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Travel', level: 1 });

    await user.click(await screen.findByRole('button', { name: "Why can't I delete?" }));
    const cantDelete = await screen.findByRole('dialog', { name: 'Can\'t delete "Travel"' });
    await user.click(within(cantDelete).getByRole('button', { name: 'Merge into…' }));

    const picker = await screen.findByRole('dialog', { name: 'Merge "Travel" into' });
    await user.click(within(picker).getByRole('button', { name: /Cash/ }));

    const confirm = await screen.findByRole('dialog', { name: 'Merge into "Cash"?' });
    expect(
      within(confirm).getByText('Every entry on Travel moves to Cash, and Travel is removed.'),
    ).toBeInTheDocument();
    expect(
      await within(confirm).findByText('2 transfers between Travel and Cash will be removed.'),
    ).toBeInTheDocument();
    expect(within(confirm).getByText("This can't be undone.")).toBeInTheDocument();

    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/accounts/default');
    });
    expect(router.state.historyAction).toBe('REPLACE');
    expect(await screen.findByText('Merged into Cash')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();

    // Cash had $100.00 inflow + -$20.00 moved from Travel (pair transfers removed) = $80.00 CAD.
    expect(await screen.findByRole('heading', { name: 'Cash', level: 1 })).toBeInTheDocument();
    expect((await screen.findAllByText('$80.00 CAD')).length).toBeGreaterThan(0);

    // Primary badge moved to Cash on /accounts and Travel is gone.
    await user.click(screen.getByRole('link', { name: 'Accounts' }));
    expect(screen.queryByRole('heading', { name: 'Travel' })).not.toBeInTheDocument();
    const cashCard = (await screen.findByRole('heading', { name: 'Cash' })).closest('li');
    if (cashCard === null) throw new Error('Cash card not found');
    expect(within(cashCard).getByText('Primary')).toBeInTheDocument();
  });

  it('omits transfer removal line when none exist and, while the merge is retrying, counts it in the banner instead of a failure toast', async () => {
    renderApp({
      path: '/accounts/travel',
      seed: [
        ...ONBOARDED,
        account('travel', 'Travel', false, 'CAD'),
        { sql: 'ALTER TABLE delete_markers RENAME TO gone', params: [] },
      ],
    });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Travel', level: 1 });

    await user.click(await screen.findByRole('button', { name: 'Merge into…' }));
    const picker = await screen.findByRole('dialog', { name: 'Merge "Travel" into' });
    await user.click(within(picker).getByRole('button', { name: /Cash/ }));

    const confirm = await screen.findByRole('dialog', { name: 'Merge into "Cash"?' });
    await waitFor(() => {
      expect(within(confirm).getByRole('button', { name: 'Merge' })).toBeEnabled();
    });
    expect(within(confirm).queryByText(/will be removed\./)).not.toBeInTheDocument();
    expect(within(confirm).getByText("This can't be undone.")).toBeInTheDocument();

    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));

    expect(await screen.findByText('1 change not saved. Retrying…')).toBeInTheDocument();
    expect(screen.queryByText('Could not merge accounts')).not.toBeInTheDocument();
  });
});
