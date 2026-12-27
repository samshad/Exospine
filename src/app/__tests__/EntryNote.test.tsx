import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CurrencyCode, Entry, MinorUnits } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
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

const CLOSE_CASH = { sql: 'UPDATE accounts SET is_closed = 1 WHERE id = ?', params: ['default'] };
const NOTED = testEntry({ title: 'Lunch', note: '  Team lunch  ' });
const usd = accountStatement(
  testAccount({ id: 'acct-usd' as AccountId, name: 'US card', currency: 'USD' as CurrencyCode }),
);
const FOREIGN = testEntry({
  title: 'Trip',
  note: 'Taxi',
  accountId: 'acct-usd' as AccountId,
  currency: 'USD' as CurrencyCode,
  equivalentAmount: 725 as MinorUnits,
  equivalentCurrency: 'CAD' as CurrencyCode,
});

async function openStored(entry: Entry, extra: readonly Statement[] = []) {
  renderApp({
    path: `/entries/${entry.id}`,
    seed: [...ONBOARDED, usd, ...entrySeed([entry]), ...extra],
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Amount');
  return { user, dialog };
}

async function openNew() {
  renderApp({ path: '/entries/new', seed: ONBOARDED });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await user.type(await within(dialog).findByLabelText('Amount'), '10');
  await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
  return { user, dialog };
}

type User = ReturnType<typeof userEvent.setup>;
const more = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'More options' });
async function openMore(user: User, dialog: HTMLElement) {
  await user.click(more(dialog));
  return within(dialog).getByLabelText('Note (optional)');
}
async function closeEditor(dialogName: string) {
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: dialogName })).toBeNull();
  });
}

describe('Note (optional)', () => {
  it('shows the trimmed note as the More options summary while collapsed', async () => {
    const { user, dialog } = await openStored(NOTED);
    expect(within(dialog).getByText('Team lunch')).toBeVisible();
    expect(within(dialog).queryByLabelText('Note (optional)')).toBeNull();
    expect(more(dialog)).toHaveAttribute('aria-expanded', 'false');
    const note = await openMore(user, dialog);
    expect(note).toHaveValue('  Team lunch  ');
    expect(within(dialog).queryByText('Team lunch', { selector: 'p' })).toBeNull();
  });

  it('shows the note read only on a Closed Account Entry', async () => {
    const { user, dialog } = await openStored(NOTED, [CLOSE_CASH]);
    const note = await openMore(user, dialog);
    expect(note).toHaveValue('  Team lunch  ');
    expect(note).toBeDisabled();
  });

  it('keeps its focus and every character while it is typed in', async () => {
    const { user, dialog } = await openNew();
    const note = await openMore(user, dialog);
    await user.type(note, 'Rent, May');
    expect(within(dialog).getByLabelText('Note (optional)')).toHaveValue('Rent, May');
    expect(within(dialog).getByLabelText('Note (optional)')).toHaveFocus();
  });

  it('Save & add another clears the note', async () => {
    const { user, dialog } = await openNew();
    await user.type(await openMore(user, dialog), 'Weekly shop');
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    });
    expect(within(dialog).getByLabelText('Note (optional)')).toHaveValue('');
  });

  it('carries the note to Transfer and back', async () => {
    const { user, dialog } = await openNew();
    await user.type(await openMore(user, dialog), 'Weekly shop');
    await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
    const transfer = await screen.findByRole('dialog', { name: 'New entry' });
    const there = await within(transfer).findByLabelText('Note (optional)');
    expect(there).toHaveValue('Weekly shop');
    await user.type(there, ' again');
    await user.click(within(transfer).getByRole('tab', { name: 'Expense' }));
    const back = await screen.findByRole('dialog', { name: 'New entry' });
    await waitFor(() => {
      expect(within(back).getByText('Weekly shop again')).toBeVisible();
    });
    expect(await openMore(user, back)).toHaveValue('Weekly shop again');
  });

  it('shows no Note section on the Transfer form of its own, only the Transfer note', async () => {
    renderApp({ path: '/entries/new?mode=transfer', seed: ONBOARDED });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    await within(dialog).findByLabelText('Amount');
    expect(within(dialog).queryByRole('button', { name: 'More options' })).toBeNull();
    expect(within(dialog).getAllByLabelText('Note (optional)')).toHaveLength(1);
  });

  it('backing out of a conversion keeps the Equivalent and the note', async () => {
    const { user, dialog } = await openStored(FOREIGN);
    await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
    const transfer = await screen.findByRole('dialog', { name: 'Edit entry' });
    const there = await within(transfer).findByLabelText('Note (optional)');
    expect(there).toHaveValue('Taxi');
    expect(within(transfer).queryByLabelText('Equivalent amount')).toBeNull();
    await user.type(there, ' fare');
    await user.click(within(transfer).getByRole('tab', { name: 'Expense' }));
    const back = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(await within(back).findByLabelText('Equivalent amount')).toHaveValue('7.25');
    expect(within(back).getByText('Taxi fare')).toBeVisible();
  });

  it('a Duplicate keeps the note', async () => {
    const { user, dialog } = await openStored(NOTED);
    await user.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
    const fresh = await screen.findByRole('dialog', { name: 'New entry' });
    expect(await within(fresh).findByText('Team lunch')).toBeVisible();
    expect(await openMore(user, fresh)).toHaveValue('  Team lunch  ');
  });

  it('asks Discard changes? after a note edit, not after Save & add another with no change', async () => {
    const { user, dialog } = await openNew();
    await user.type(await openMore(user, dialog), 'Weekly shop');
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await closeEditor('New entry');
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
  });

  it('asks Discard changes? after an edit to the note alone', async () => {
    const { user, dialog } = await openStored(NOTED);
    await user.type(await openMore(user, dialog), '!');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeVisible();
  });

  it('saves a note-only edit and keeps the Amount', async () => {
    const { user, dialog } = await openStored(NOTED);
    const note = await openMore(user, dialog);
    await user.clear(note);
    await user.type(note, '  Client lunch ');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closeEditor('Edit entry');
    await user.click(await screen.findByRole('button', { name: /Lunch/ }));
    const again = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(await within(again).findByText('Client lunch')).toBeVisible();
    expect(within(again).getByLabelText('Amount')).toHaveValue('12.00');
  });

  it('saves an Amount-only edit and keeps the note', async () => {
    const { user, dialog } = await openStored(NOTED);
    const amount = within(dialog).getByLabelText('Amount');
    await user.clear(amount);
    await user.type(amount, '20');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closeEditor('Edit entry');
    await user.click(await screen.findByRole('button', { name: /Lunch/ }));
    const again = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(await within(again).findByText('Team lunch')).toBeVisible();
    expect(within(again).getByLabelText('Amount')).toHaveValue('20.00');
  });

  it('focuses the note after a failed Save on a note over the limit', async () => {
    const { user, dialog } = await openStored(
      testEntry({ title: 'Lunch', note: 'x'.repeat(5001) }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Note (optional)')).toHaveFocus();
    });
    expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeVisible();
  });
});
