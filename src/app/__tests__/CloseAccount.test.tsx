import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type MinorUnits,
} from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UNDO_WINDOW_MS } from '@/shared/lib/undo-window';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { keptStart } from './helpers/kept-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

function account(id: string, name: string, closed = false): Statement {
  return accountStatement(testAccount({ id: id as AccountId, name, isClosed: closed }));
}

function must<T>(value: T | null): T {
  if (value === null) throw new Error('element not found');
  return value;
}

const PRIMARY: Statement = {
  sql: 'INSERT INTO device_preferences (key, value) VALUES (?, ?)',
  params: ['primaryAccountId', 'chq'],
};

const MONEY = entrySeed([
  testEntry({
    id: 'in' as EntryId,
    accountId: 'chq' as AccountId,
    amount: 5000 as MinorUnits,
    occurredOn: '2026-12-01' as CivilDate,
    direction: 'inflow',
    categoryId: 'cat-groceries' as CategoryId,
  }),
]);

const SEED = [...ONBOARDED, account('chq', 'Chequing'), PRIMARY];

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

function cardOf(name: string): HTMLElement {
  return must(screen.getByRole('heading', { name }).closest('li'));
}

async function closeChequingFromList(user: ReturnType<typeof userEvent.setup>) {
  const chequing = (await screen.findByRole('heading', { name: 'Chequing' })).closest('li');
  await user.click(within(must(chequing)).getByRole('button', { name: 'Close account' }));
  await user.click(
    within(await screen.findByRole('dialog', { name: 'Close "Chequing"?' })).getByRole('button', {
      name: 'Close',
    }),
  );
  await screen.findByText('Closed Chequing.');
}

async function closeFromDetails(
  seed: readonly Statement[] = SEED,
  start?: ReturnType<typeof keptStart>['start'],
) {
  renderApp({ path: '/accounts/chq', seed, ...(start && { start }) });
  const user = userEvent.setup();
  await screen.findByRole('heading', { name: 'Chequing' });
  await user.click(screen.getByRole('button', { name: 'Close' }));
  const dialog = await screen.findByRole('dialog', { name: 'Close "Chequing"?' });
  return { user, dialog };
}

describe('Close account', () => {
  it('confirms with the balance text and no warning at zero', async () => {
    const { dialog } = await closeFromDetails();
    expect(
      within(dialog).getByText(
        'Balance: $0.00 CAD. A closed account takes no new entries; its past entries stay as read-only history. You can undo this for a few seconds.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/correct the balance to zero/)).not.toBeInTheDocument();
  });

  it('adds the warning line when money is left', async () => {
    const { dialog } = await closeFromDetails([...SEED, ...MONEY]);
    expect(
      within(dialog).getByText(
        "Balance is $50.00 CAD. If that money is gone, correct the balance to zero first \u2014 you can't after closing.",
      ),
    ).toBeInTheDocument();
  });

  it('says money is owed, not left, when the balance is below zero', async () => {
    const visa = accountStatement(
      testAccount({ id: 'visa' as AccountId, name: 'Visa', type: 'credit-card' }),
    );
    const owed = entrySeed([
      testEntry({
        id: 'out' as EntryId,
        accountId: 'visa' as AccountId,
        amount: 50000 as MinorUnits,
        occurredOn: '2026-12-01' as CivilDate,
        direction: 'outflow',
        categoryId: 'cat-groceries' as CategoryId,
      }),
    ]);
    renderApp({ path: '/accounts/visa', seed: [...SEED, visa, ...owed] });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Visa' });
    await user.click(screen.getByRole('button', { name: 'Close' }));
    const dialog = await screen.findByRole('dialog', { name: 'Close "Visa"?' });
    expect(
      within(dialog).getByText(
        "You still owe $500.00 CAD on this account. Keep it open until it is paid off; you can't record payments after closing.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/that money is gone/)).not.toBeInTheDocument();
  });

  it('says an account that is not a credit card is below zero', async () => {
    const overdrawn = entrySeed([
      testEntry({
        id: 'out' as EntryId,
        accountId: 'chq' as AccountId,
        amount: 50000 as MinorUnits,
        occurredOn: '2026-12-01' as CivilDate,
        direction: 'outflow',
        categoryId: 'cat-groceries' as CategoryId,
      }),
    ]);
    const { dialog } = await closeFromDetails([...SEED, ...overdrawn]);
    expect(
      within(dialog).getByText(
        "This account is $500.00 CAD below zero. If you owe it, keep the account open until it is paid off; if not, correct the balance first. You can't do either after closing.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/that money is gone/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/You still owe/)).not.toBeInTheDocument();
  });

  it('shows no failure text while the close is retrying, and the banner counts it', async () => {
    const trigger: Statement = {
      sql: "CREATE TRIGGER no_close BEFORE UPDATE ON accounts BEGIN SELECT RAISE(ABORT, 'disk full'); END",
      params: [],
    };
    const { dialog, user } = await closeFromDetails([...SEED, trigger]);
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('1 change not saved. Retrying\u2026')).toBeInTheDocument();
    expect(
      screen.queryByText("Couldn't close Chequing. Nothing was changed."),
    ).not.toBeInTheDocument();
  });

  it('shows the failure text when the close is refused', async () => {
    const controlled = controlledStart(SEED);
    renderApp({ path: '/accounts/chq', start: controlled.start });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Chequing' });
    await user.click(screen.getByRole('button', { name: 'Close' }));
    const dialog = await screen.findByRole('dialog', { name: 'Close "Chequing"?' });
    controlled.stop();
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(
      await screen.findByText("Couldn't close Chequing. Nothing was changed."),
    ).toBeInTheDocument();
  });

  it('keeps the Account open when cancelled', async () => {
    const { user, dialog } = await closeFromDetails();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('closes, moves Primary to the Default Account, and Undo puts both back', async () => {
    const { start, query } = keptStart(SEED);
    const primary = () =>
      query("SELECT value FROM device_preferences WHERE key = 'primaryAccountId'");
    const { user, dialog } = await closeFromDetails(SEED, start);
    expect(await primary()).toEqual([{ value: 'chq' }]);
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    const toastText = await screen.findByText('Closed Chequing.');
    const toastItem = toastText.closest('li');
    expect(toastItem?.querySelector('svg.lucide-lock')).not.toBeNull();
    // the page turns read-only
    expect(await screen.findByRole('link', { name: 'Account info' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New Entry' })).not.toBeInTheDocument();
    await waitFor(async () => {
      expect(await primary()).toEqual([{ value: DEFAULT_ACCOUNT_ID }]);
    });

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit account' })).toBeInTheDocument();
    await waitFor(async () => {
      expect(await primary()).toEqual([{ value: 'chq' }]);
    });
  });

  it('shows the closed Account under "Closed Accounts" and Undo restores Primary', async () => {
    renderApp({ path: '/accounts', seed: SEED });
    const user = userEvent.setup();
    const chequing = (await screen.findByRole('heading', { name: 'Chequing' })).closest('li');
    if (chequing === null) throw new Error('no card');
    expect(within(chequing).getByText('Primary')).toBeInTheDocument();
    await user.click(within(chequing).getByRole('button', { name: 'Close account' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Close "Chequing"?' })).getByRole('button', {
        name: 'Close',
      }),
    );
    expect(await screen.findByText('Closed Chequing.')).toBeInTheDocument();
    const closedHeading = await screen.findByRole('heading', { name: 'Closed Accounts' });
    const closedList = must(closedHeading.parentElement);
    expect(within(closedList).getByText('Chequing')).toBeInTheDocument();
    expect(within(closedList).getByText('Closed · Read-only')).toBeInTheDocument();
    const cash = screen.getByRole('heading', { name: 'Cash' }).closest('li') as HTMLElement;
    expect(within(cash).getByText('Primary')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Closed Accounts' })).not.toBeInTheDocument();
    });
    const back = screen.getByRole('heading', { name: 'Chequing' }).closest('li') as HTMLElement;
    expect(within(back).getByText('Primary')).toBeInTheDocument();
    expect(
      within(
        screen.getByRole('heading', { name: 'Cash' }).closest('li') as HTMLElement,
      ).queryByText('Primary'),
    ).not.toBeInTheDocument();
  });

  it('Undo after closing the Primary Account puts Primary back', async () => {
    renderApp({ path: '/accounts', seed: SEED });
    const user = userEvent.setup();
    await closeChequingFromList(user);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Closed Accounts' })).not.toBeInTheDocument();
    });
    expect(within(cardOf('Chequing')).getByText('Primary')).toBeInTheDocument();
    expect(within(cardOf('Cash')).queryByText('Primary')).not.toBeInTheDocument();
  });

  it('Undo keeps the Primary picked after the close, even the Default Account again', async () => {
    renderApp({ path: '/accounts', seed: [...SEED, account('sav', 'Savings')] });
    const user = userEvent.setup();
    await closeChequingFromList(user);
    await user.click(
      within(cardOf('Savings')).getByRole('button', { name: 'Make primary account' }),
    );
    await waitFor(() => {
      expect(within(cardOf('Savings')).getByText('Primary')).toBeInTheDocument();
    });
    await user.click(within(cardOf('Cash')).getByRole('button', { name: 'Make primary account' }));
    await waitFor(() => {
      expect(within(cardOf('Cash')).getByText('Primary')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Closed Accounts' })).not.toBeInTheDocument();
    });
    expect(within(cardOf('Cash')).getByText('Primary')).toBeInTheDocument();
    expect(within(cardOf('Chequing')).queryByText('Primary')).not.toBeInTheDocument();
  });

  it('lets the Undo expire after 5 seconds and keeps the Account closed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
    renderApp({ path: '/accounts', seed: SEED });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const chequing = (await screen.findByRole('heading', { name: 'Chequing' })).closest('li');
    if (chequing === null) throw new Error('no card');
    await user.click(within(chequing).getByRole('button', { name: 'Close account' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close' }),
    );
    expect(await screen.findByText('Closed Chequing.')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(UNDO_WINDOW_MS + 1000);
    });
    await waitFor(() => {
      expect(screen.queryByText('Closed Chequing.')).not.toBeInTheDocument();
    });
    const cash = screen.getByRole('heading', { name: 'Cash' }).closest('li') as HTMLElement;
    expect(within(cash).getByText('Primary')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Closed Accounts' })).toBeInTheDocument();
  });

  it('disables Close on the Default Account and says why', async () => {
    renderApp({ path: '/accounts', seed: SEED });
    const user = userEvent.setup();
    const cash = (await screen.findByRole('heading', { name: 'Cash' })).closest('li');
    if (cash === null) throw new Error('no card');
    const button = within(cash).getByRole('button', { name: 'Close account' });
    expect(button).toBeDisabled();
    await user.hover(must(button.parentElement));
    expect(
      (await screen.findAllByText('Cash is your built-in account and must stay open.')).length,
    ).toBeGreaterThan(0);
  });

  it('gives a Closed Account no Close buttons', async () => {
    renderApp({ path: '/accounts', seed: [...ONBOARDED, account('old', 'Old card', true)] });
    const card = (await screen.findByRole('heading', { name: 'Old card' })).closest('li');
    if (card === null) throw new Error('no card');
    expect(within(card).queryByRole('button', { name: 'Close account' })).not.toBeInTheDocument();
  });
});
