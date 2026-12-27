import type { StartupResult } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import {
  type AccountId,
  type CategoryId,
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  type MinorUnits,
  taxRateFromThousandths,
} from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const CLOSE_CASH = {
  sql: 'UPDATE accounts SET is_closed = 1 WHERE id = ?',
  params: [DEFAULT_ACCOUNT_ID],
};

async function openRow(
  rowName: string,
  entries = [testEntry({ title: 'Lunch', note: 'Soup' })],
  start?: () => Promise<StartupResult>,
) {
  const rendered = renderApp({
    path: '/entries',
    seed: [...ONBOARDED, ...entrySeed(entries)],
    ...(start ? { start } : {}),
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await user.click(await screen.findByRole('button', { name: new RegExp(rowName) }));
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Amount');
  return { ...rendered, user, dialog };
}

describe('Edit an Entry', () => {
  it('opens the tapped row with its stored values and no Save & add another', async () => {
    const { dialog, router } = await openRow('Lunch');
    expect(router.state.location.pathname).toBe('/entries/entry-1');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('12.00');
    expect(within(dialog).getByLabelText('Title (optional)')).toHaveValue('Lunch');
    expect(within(dialog).getByRole('tab', { name: 'Expense' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(dialog).getByRole('button', { name: 'Groceries' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(dialog).getByRole('combobox', { name: 'Account' })).toHaveTextContent('Cash');
    expect(
      within(dialog).queryByRole('button', { name: 'Save & add another' }),
    ).not.toBeInTheDocument();
  });

  it('takes Income from an Inflow Entry', async () => {
    const { dialog } = await openRow('Pay', [
      testEntry({ title: 'Pay', direction: 'inflow', categoryId: null }),
    ]);
    expect(within(dialog).getByRole('tab', { name: 'Income' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('shows a change in the list and says Saved.', async () => {
    const { user, dialog } = await openRow('Lunch');
    const title = within(dialog).getByLabelText('Title (optional)');
    await user.clear(title);
    await user.type(title, 'Late lunch');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Late lunch')).toBeInTheDocument();
    expect(screen.queryByText('Lunch')).not.toBeInTheDocument();
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
  });

  it('keeps a tax snapshot and every other hidden field after an edit', async () => {
    const rate = taxRateFromThousandths(5000);
    const taxed = testEntry({
      title: 'Taxed',
      taxRateId: 'gst',
      taxLabel: 'GST',
      taxRate: rate.ok ? rate.value : null,
      taxAmount: 57 as MinorUnits,
      taxIsManual: true,
      timeOfDay: 3600,
    });
    const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
    const base = memoryStart([...ONBOARDED, ...entrySeed([taxed])]);
    const start = async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    };
    const { user, dialog, router } = await openRow('Taxed', [taxed], start);
    await user.clear(within(dialog).getByLabelText('Amount'));
    await user.type(within(dialog).getByLabelText('Amount'), '20');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    const rows = await opened[0]?.client.query<Record<string, string | number | null>>(
      "SELECT * FROM entries WHERE id = 'entry-1'",
    );
    const stored = rows?.[0];
    expect(stored).toMatchObject({
      amount: 2000,
      tax_rate_id: 'gst',
      tax_label: 'GST',
      tax_rate: 5000,
      tax_amount: 57,
      tax_is_manual: 1,
      time_of_day: 3600,
      created_at: taxed.createdAt,
    });
    expect(stored?.updated_at).not.toBe(taxed.updatedAt);
  });

  it('clears the time when the time field is emptied and saved', async () => {
    const timed = testEntry({ title: 'Timed', timeOfDay: 3600 });
    const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
    const base = memoryStart([...ONBOARDED, ...entrySeed([timed])]);
    const start = async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    };
    const { user, dialog, router } = await openRow('Timed', [timed], start);
    expect(within(dialog).getByLabelText<HTMLInputElement>('Time').value).toBe('01:00');
    await user.clear(within(dialog).getByLabelText('Time'));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    const rows = await opened[0]?.client.query<Record<string, string | number | null>>(
      "SELECT time_of_day FROM entries WHERE id = 'entry-1'",
    );
    expect(rows?.[0]).toEqual({ time_of_day: null });
  });

  it('shows the closed Account on a read-only Entry, and a new Entry cannot pick it', async () => {
    const rendered = renderApp({
      path: '/entries',
      seed: [...ONBOARDED, ...entrySeed([testEntry({ title: 'Lunch' })]), CLOSE_CASH],
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: /Lunch/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(await within(dialog).findByRole('combobox', { name: 'Account' })).toHaveTextContent(
      'Cash',
    );
    // The footer Close (the corner X is also named Close).
    await user.click(within(dialog).getByText('Close', { selector: 'button' }));
    await waitFor(() => {
      expect(rendered.router.state.location.pathname).toBe('/entries');
    });
    await rendered.router.navigate('/entries/new');
    const fresh = await screen.findByRole('dialog', { name: 'New entry' });
    expect(await within(fresh).findByRole('combobox', { name: 'Account' })).toHaveTextContent(
      'Choose an account',
    );
  });

  it('shows Account missing and asks for an Account on Save, then saves after one is picked', async () => {
    const entry = testEntry({ title: 'Lunch', accountId: 'gone' as AccountId });
    const { user, dialog, router } = await openRow('Lunch', [entry]);
    const picker = within(dialog).getByRole('combobox', { name: 'Account' });
    expect(picker).toHaveTextContent('Account missing');
    // Form and baseline agree, so opening it is not a change.
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Choose an account')).toBeVisible();
    expect(router.state.location.pathname).toBe('/entries/entry-1');
    await user.click(picker);
    await user.click(await screen.findByRole('option', { name: /Cash/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
  });

  it('keeps a Category of the other kind when saving an unrelated change', async () => {
    const salary = 'cat-salary' as CategoryId;
    const start = memoryStart([
      ...ONBOARDED,
      ...entrySeed([testEntry({ title: 'Refund', categoryId: salary })]),
    ]);
    const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
    const { user, dialog, router } = await openRow('Refund', [], async () => {
      const result = await start();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    });
    await user.type(within(dialog).getByLabelText('Title (optional)'), ' back');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    const rows = await opened[0]?.client.query<Record<string, string | number | null>>(
      "SELECT title, category_id, direction FROM entries WHERE id = 'entry-1'",
    );
    expect(rows?.[0]).toEqual({
      title: 'Refund back',
      category_id: 'cat-salary',
      direction: 'outflow',
    });
  });

  it('shows the load failure, not a blank form, for an Entry in an unknown currency', async () => {
    renderApp({
      path: '/entries/entry-1',
      seed: [
        ...ONBOARDED,
        ...entrySeed([testEntry({ title: 'Odd', currency: 'XXZ' as CurrencyCode })]),
      ],
    });
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(await within(dialog).findByText('Could not open the entry. Try again.')).toBeVisible();
    expect(within(dialog).queryByLabelText('Amount')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
  });

  it('shows the load failure for a missing Entry, and Close leaves', async () => {
    const { router } = renderApp({ path: '/entries/nope', seed: ONBOARDED });
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(await within(dialog).findByText('Could not open the entry. Try again.')).toBeVisible();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    // One button named Close: the corner X is hidden on a load failure.
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
  });
});
