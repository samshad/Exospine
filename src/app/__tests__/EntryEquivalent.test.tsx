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

function usdAccount(): Statement {
  return accountStatement(
    testAccount({ id: 'acct-usd' as AccountId, name: 'US card', currency: 'USD' as CurrencyCode }),
  );
}

/** A new Entry on a USD Account while the Main Currency is CAD: a foreign-currency Entry. */
async function openNew() {
  renderApp({ path: '/entries/new?account=acct-usd', seed: [...ONBOARDED, usdAccount()] });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  await user.type(within(dialog).getByLabelText('Amount'), '10');
  await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
  return { user, dialog };
}

async function pickCad(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole('radio', { name: /CAD/ }));
}

const CLOSE_USD = { sql: 'UPDATE accounts SET is_closed = 1 WHERE id = ?', params: ['acct-usd'] };
const HELD = testEntry({
  title: 'Trip',
  accountId: 'acct-usd' as AccountId,
  currency: 'USD' as CurrencyCode,
  equivalentAmount: 725 as MinorUnits,
  equivalentCurrency: 'CAD' as CurrencyCode,
});

async function openFromList() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await user.click(await screen.findByRole('button', { name: /Trip/ }));
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Equivalent amount');
  return dialog;
}

/** An Entry held on the USD Account (or any Entry), opened from its own route. */
async function openStored(entry: Entry, extra: readonly Statement[] = []) {
  renderApp({
    path: `/entries/${entry.id}`,
    seed: [...ONBOARDED, usdAccount(), ...entrySeed([entry]), ...extra],
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Equivalent amount');
  return { user, dialog };
}

describe('Equivalent (optional)', () => {
  it('drops the joiner of a pasted amount', async () => {
    const { user, dialog } = await openNew();
    const field = within(dialog).getByLabelText('Equivalent amount');
    await user.click(field);
    await user.paste('\u2212\u2060$7.25');
    expect(field).toHaveValue('\u2212$7.25');
  });

  it('sits under Amount for a foreign-currency Entry, never offers the Entry currency, and saves', async () => {
    const { user, dialog } = await openNew();
    expect(within(dialog).queryByRole('button', { name: 'More options' })).toBeInTheDocument();
    expect(within(dialog).getByText('CAD Equivalent (optional)')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Search currencies'), 'USD');
    expect(within(dialog).queryByRole('radio', { name: /USD/ })).not.toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('Search currencies'));
    await user.type(within(dialog).getByLabelText('Equivalent amount'), '7.25');
    await pickCad(user, dialog);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    // Let the New entry dialog finish closing, so the row clicked is the one that stays.
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await user.click(
      (await screen.findAllByRole('button', { name: /Groceries/ })).at(0) ?? document.body,
    );
    const edit = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(await within(edit).findByLabelText('Equivalent amount')).toHaveValue('7.25');
    expect(within(edit).getByRole('radio', { name: /CAD/ })).toBeChecked();
  });

  it('is not shown for an Entry in the Main Currency', async () => {
    renderApp({ path: '/entries/new', seed: ONBOARDED });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    await within(dialog).findByLabelText('Amount');
    expect(within(dialog).queryByLabelText('Equivalent amount')).not.toBeInTheDocument();
  });

  it('is not inside More options, and a problem there does not open it', async () => {
    const { user, dialog } = await openNew();
    expect(within(dialog).queryByLabelText('Note (optional)')).not.toBeInTheDocument();
    await pickCad(user, dialog);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('Enter both an amount and a currency, or leave both empty.'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Note (optional)')).not.toBeInTheDocument();
  });

  it('stays shown after a switch to a Main-Currency Account, so its problem is seen', async () => {
    const { user, dialog } = await openNew();
    await user.type(within(dialog).getByLabelText('Equivalent amount'), '5');
    await pickCad(user, dialog);
    await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
    await user.click(screen.getByRole('option', { name: /Cash/ }));
    expect(within(dialog).getByLabelText('Equivalent amount')).toHaveValue('5');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('Enter both an amount and a currency, or leave both empty.'),
    ).toBeVisible();
  });

  it('takes the Main Currency when an amount is typed with no currency picked', async () => {
    const { user, dialog } = await openNew();
    expect(within(dialog).getByRole('radio', { name: /CAD/ })).not.toBeChecked();
    await user.type(within(dialog).getByLabelText('Equivalent amount'), '7.25');
    expect(within(dialog).getByRole('radio', { name: /CAD/ })).toBeChecked();
    await user.click(within(dialog).getByRole('radio', { name: /AED/ }));
    await user.clear(within(dialog).getByLabelText('Equivalent amount'));
    await user.type(within(dialog).getByLabelText('Equivalent amount'), '9');
    expect(within(dialog).getByRole('radio', { name: /AED/ })).toBeChecked();
  });

  it('gives a plain message for too many decimals', async () => {
    const { user, dialog } = await openNew();
    await user.type(within(dialog).getByLabelText('Equivalent amount'), '1.234');
    await pickCad(user, dialog);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('CAD amounts can have at most 2 decimals'),
    ).toBeInTheDocument();
  });

  it('lists CAD, then Account currencies, then the rest, and Clear empties both', async () => {
    const { user, dialog } = await openNew();
    const radios = within(dialog).getAllByRole('radio');
    expect(radios.at(0)).toHaveAccessibleName(/CAD/);
    expect(radios.at(1)).toHaveAccessibleName(/AED/);
    await user.type(within(dialog).getByLabelText('Equivalent amount'), '5');
    await user.click(within(dialog).getByRole('button', { name: 'Clear' }));
    expect(within(dialog).getByLabelText('Equivalent amount')).toHaveValue('');
  });

  it('opens an Entry that has an Equivalent with its values', async () => {
    renderApp({
      path: '/entries',
      seed: [
        ...ONBOARDED,
        usdAccount(),
        ...entrySeed([
          testEntry({
            title: 'Trip',
            accountId: 'acct-usd' as AccountId,
            currency: 'USD' as CurrencyCode,
            equivalentAmount: 725 as MinorUnits,
            equivalentCurrency: 'CAD' as CurrencyCode,
          }),
        ]),
      ],
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: /Trip/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(await within(dialog).findByLabelText('Equivalent amount')).toHaveValue('7.25');
  });

  it('focuses the Equivalent ahead of an Account error after a failed Save', async () => {
    const { user, dialog } = await openStored(
      testEntry({
        accountId: 'acct-gone' as AccountId,
        currency: 'USD' as CurrencyCode,
        equivalentAmount: 725 as MinorUnits,
        equivalentCurrency: 'CAD' as CurrencyCode,
      }),
    );
    const equivalent = within(dialog).getByLabelText('Equivalent amount');
    await user.clear(equivalent);
    await user.type(equivalent, '1.234');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Choose an account')).toBeVisible();
    expect(within(dialog).getByText('CAD amounts can have at most 2 decimals')).toBeVisible();
    expect(within(dialog).getByLabelText('Equivalent amount')).toHaveFocus();
  });

  it('keeps its focus and every character while it is typed in', async () => {
    const { user, dialog } = await openNew();
    await user.type(within(dialog).getByLabelText('Equivalent amount'), '12.5');
    expect(within(dialog).getByLabelText('Equivalent amount')).toHaveValue('12.5');
    expect(within(dialog).getByLabelText('Equivalent amount')).toHaveFocus();
  });

  it('shows the Equivalent read only on a Closed Account Entry', async () => {
    const { dialog } = await openStored(HELD, [CLOSE_USD]);
    expect(within(dialog).getByLabelText('Equivalent amount')).toHaveValue('7.25');
    expect(within(dialog).getByLabelText('Equivalent amount')).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Clear' })).toBeDisabled();
  });

  it('Save & add another clears the Equivalent', async () => {
    const { user, dialog } = await openNew();
    await user.type(within(dialog).getByLabelText('Equivalent amount'), '7.25');
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    });
    expect(within(dialog).getByLabelText('Equivalent amount')).toHaveValue('');
    expect(within(dialog).getByText('CAD Equivalent (optional)')).toBeInTheDocument();
  });

  it('an Equivalent typed before a switch to Transfer and back is gone', async () => {
    const { user, dialog } = await openNew();
    await user.type(within(dialog).getByLabelText('Equivalent amount'), '7.25');
    await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
    const transfer = await screen.findByRole('dialog', { name: 'New entry' });
    await waitFor(() => {
      expect(within(transfer).queryByLabelText('Equivalent amount')).toBeNull();
    });
    await user.click(within(transfer).getByRole('tab', { name: 'Expense' }));
    const back = await screen.findByRole('dialog', { name: 'New entry' });
    expect(await within(back).findByLabelText('Equivalent amount')).toHaveValue('');
  });

  it('a Duplicate keeps the Equivalent', async () => {
    const { user, dialog } = await openStored(HELD);
    await user.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
    const fresh = await screen.findByRole('dialog', { name: 'New entry' });
    expect(await within(fresh).findByLabelText('Equivalent amount')).toHaveValue('7.25');
    expect(within(fresh).getByRole('radio', { name: /CAD/ })).toBeChecked();
  });

  it('asks Discard changes? after an Equivalent edit', async () => {
    const { user, dialog } = await openStored(HELD);
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).toBeNull();
    });
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
    const again = await openStored(HELD);
    await again.user.type(within(again.dialog).getByLabelText('Equivalent amount'), '5');
    await again.user.click(within(again.dialog).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeVisible();
  });

  it('saves an Equivalent-only edit and keeps the Amount', async () => {
    const { user, dialog } = await openStored(HELD);
    const equivalent = within(dialog).getByLabelText('Equivalent amount');
    await user.clear(equivalent);
    await user.type(equivalent, '9.5');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).toBeNull();
    });
    const reopened = await openFromList();
    expect(within(reopened).getByLabelText('Amount')).toHaveValue('12.00');
    expect(within(reopened).getByLabelText('Equivalent amount')).toHaveValue('9.50');
  });

  it('saves an Amount-only edit and keeps the Equivalent', async () => {
    const { user, dialog } = await openStored(HELD);
    const amount = within(dialog).getByLabelText('Amount');
    await user.clear(amount);
    await user.type(amount, '20');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).toBeNull();
    });
    const reopened = await openFromList();
    expect(within(reopened).getByLabelText('Amount')).toHaveValue('20.00');
    expect(within(reopened).getByLabelText('Equivalent amount')).toHaveValue('7.25');
    expect(within(reopened).getByRole('radio', { name: /CAD/ })).toBeChecked();
  });
});
