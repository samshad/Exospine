import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { Statement } from '@/db';
import { RETRY_MS } from '@/db/save/save-tracker';
import type { AccountId, CurrencyCode } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

function account(id: string, name: string, currency = 'CAD', closed = false): Statement {
  return accountStatement(
    testAccount({
      id: id as AccountId,
      name,
      currency: currency as CurrencyCode,
      isClosed: closed,
    }),
  );
}

const LUNCH = testEntry({ title: 'Lunch', occurredOn: '2026-12-10' as never, note: 'Soup' });

async function open(seed: readonly Statement[], rowName = 'Lunch') {
  const rendered = renderApp({ path: '/entries', seed: [...ONBOARDED, ...seed] });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await user.click(await screen.findByRole('button', { name: new RegExp(rowName) }));
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Amount');
  return { ...rendered, user, dialog };
}

describe('Duplicate', () => {
  it('turns the editor into a new Entry dated today, and Save adds it', async () => {
    const { dialog, user } = await open(entrySeed([LUNCH]));
    expect(within(dialog).queryByRole('button', { name: 'Copy to account…' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
    const fresh = await screen.findByRole('dialog', { name: 'New entry' });
    expect(within(fresh).getByLabelText('Amount')).toHaveValue('12.00');
    expect(within(fresh).getByLabelText('Title (optional)')).toHaveValue('Lunch');
    expect(within(fresh).getByRole('button', { name: 'Today' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(fresh).queryByRole('button', { name: 'Duplicate' })).toBeNull();
    // Leaving for the Transfer form would drop the duplicate and reopen the saved Entry.
    expect(within(fresh).queryByRole('tab', { name: 'Transfer' })).toBeNull();
    await user.click(within(fresh).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findAllByRole('button', { name: /Lunch/ })).toHaveLength(2);
  });

  it('asks before discarding unsaved edits, then duplicates the saved Entry', async () => {
    const { dialog, user } = await open(entrySeed([LUNCH]));
    const amount = within(dialog).getByLabelText('Amount');
    await user.clear(amount);
    await user.type(amount, '99');
    await user.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
    const ask = await screen.findByRole('dialog', { name: 'Discard changes?' });
    expect(within(ask).getByText(/The copy is made from the saved entry/)).toBeVisible();
    await user.click(within(ask).getByRole('button', { name: 'Keep Editing' }));
    expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeVisible();
    expect(screen.getByLabelText('Amount')).toHaveValue('99');
    await user.click(screen.getByRole('button', { name: 'Duplicate' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Discard changes?' })).getByRole('button', {
        name: 'Discard and duplicate',
      }),
    );
    const fresh = await screen.findByRole('dialog', { name: 'New entry' });
    expect(within(fresh).getByLabelText('Amount')).toHaveValue('12.00');
  });

  it('is not offered on a Balance Correction or a closed Account Entry', async () => {
    const correction = testEntry({
      kind: 'balance-correction',
      categoryId: null,
      title: 'Balance correction',
    });
    const { dialog } = await open(entrySeed([correction]), 'Balance correction');
    expect(within(dialog).queryByRole('button', { name: 'Duplicate' })).toBeNull();
  });
});

describe('Copy to account', () => {
  const OLD = [account('old', 'Old savings', 'CAD', true)];
  const ON_OLD = entrySeed([{ ...LUNCH, accountId: 'old' as never }]);

  it('lists only open Accounts in the same currency and copies to the chosen one', async () => {
    const seed = [
      ...OLD,
      account('chq', 'Chequing'),
      account('usd', 'Dollars', 'USD'),
      account('shut', 'Shut', 'CAD', true),
      ...ON_OLD,
    ];
    const { dialog, user } = await open(seed);
    expect(within(dialog).queryByRole('button', { name: 'Duplicate' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Copy to account…' }));
    const copy = await screen.findByRole('dialog', { name: 'Copy to account' });
    expect(within(copy).getByText('Only CAD accounts are shown.')).toBeVisible();
    // The Default Account (Cash) is preselected.
    const picker = within(copy).getByRole('combobox', { name: 'Account' });
    expect(picker).toHaveTextContent('Cash');
    await user.click(picker);
    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options).toEqual(['Cash · CAD', 'Chequing · CAD']);
    await user.click(screen.getByRole('option', { name: 'Chequing · CAD' }));
    await user.click(within(copy).getByRole('button', { name: 'Copy' }));
    expect(
      await screen.findByText('Copied to Chequing. The original stays in the closed account.'),
    ).toBeInTheDocument();
    // The editor stays open on the original.
    expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeVisible();
    await user.click(screen.getByText('Close', { selector: 'button' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findAllByRole('button', { name: /Lunch/ })).toHaveLength(2);
  });

  it('says when no open Account fits', async () => {
    const { dialog } = await open([
      { sql: 'UPDATE accounts SET is_closed = 1', params: [] },
      ...entrySeed([LUNCH]),
    ]);
    const button = within(dialog).getByRole('button', { name: 'Copy to account…' });
    expect(button).toBeDisabled();
    expect(within(dialog).getByText('No open CAD account to copy to.')).toBeVisible();
  });
});

describe('Copy to account while the first copy retries', () => {
  const FAIL_INSERTS: Statement = {
    sql: "CREATE TRIGGER no_insert BEFORE INSERT ON entries BEGIN SELECT RAISE(ABORT, 'disk full'); END",
    params: [],
  };
  const ALLOW_INSERTS: Statement = { sql: 'DROP TRIGGER no_insert', params: [] };
  const SEED = [
    account('old', 'Old savings', 'CAD', true),
    account('chq', 'Chequing'),
    ...entrySeed([{ ...LUNCH, accountId: 'old' as never }]),
  ];
  const COPIED = 'Copied to Chequing. The original stays in the closed account.';

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  });

  async function openEditor(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: /Lunch/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Amount');
    return dialog;
  }

  async function pressCopy(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
    await user.click(within(dialog).getByRole('button', { name: 'Copy to account…' }));
    const copy = await screen.findByRole('dialog', { name: 'Copy to account' });
    await user.click(within(copy).getByRole('combobox', { name: 'Account' }));
    await user.click(screen.getByRole('option', { name: 'Chequing · CAD' }));
    await user.click(within(copy).getByRole('button', { name: 'Copy' }));
  }

  async function start() {
    const controlled = controlledStart([...ONBOARDED, ...SEED, FAIL_INSERTS]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp({ path: '/entries', start: controlled.start });
    return { controlled, user, dialog: await openEditor(user) };
  }

  const lunches = () => screen.queryAllByRole('button', { name: /Lunch/ });

  it('makes one copy when Copy is pressed again while the first is retrying', async () => {
    const { controlled, user, dialog } = await start();
    await pressCopy(user, dialog);
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    await pressCopy(user, dialog);
    await act(async () => {
      await controlled.write([ALLOW_INSERTS]);
      await vi.advanceTimersByTimeAsync(RETRY_MS);
    });
    expect(await screen.findByText(COPIED)).toBeVisible();
    await user.click(screen.getByText('Close', { selector: 'button' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findAllByRole('button', { name: /Lunch/ })).toHaveLength(2);
    expect(lunches()).toHaveLength(2);
  });

  it('makes one copy when the Entry is closed, reopened and Copy pressed again while the first copy retries', async () => {
    const { controlled, user, dialog } = await start();
    await pressCopy(user, dialog);
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    await user.click(screen.getByText('Close', { selector: 'button' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await pressCopy(user, await openEditor(user));
    await act(async () => {
      await controlled.write([ALLOW_INSERTS]);
      await vi.advanceTimersByTimeAsync(RETRY_MS);
    });
    expect(await screen.findByText(COPIED)).toBeVisible();
    await user.click(screen.getByText('Close', { selector: 'button' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findAllByRole('button', { name: /Lunch/ })).toHaveLength(2);
  });

  it('shows the copied toast and frees Copy once the retried copy saves', async () => {
    const { controlled, user, dialog } = await start();
    await pressCopy(user, dialog);
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    await controlled.write([ALLOW_INSERTS]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RETRY_MS);
    });
    expect(await screen.findByText(COPIED)).toBeVisible();
    await pressCopy(user, screen.getByRole('dialog', { name: 'Edit entry' }));
    const close = screen.getByText('Close', { selector: 'button' });
    await waitFor(() => {
      expect(close).toBeEnabled();
    });
    await user.click(close);
    await waitFor(() => {
      expect(lunches()).toHaveLength(3);
    });
  });
});
