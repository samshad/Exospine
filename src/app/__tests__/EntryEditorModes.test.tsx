import { entrySeed, testEntry } from '@/db/testing';
import { type CivilDate, DEFAULT_ACCOUNT_ID } from '@/domain';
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

const CLOSE_CASH = {
  sql: 'UPDATE accounts SET is_closed = 1 WHERE id = ?',
  params: [DEFAULT_ACCOUNT_ID],
};
const CORRECTION = testEntry({
  kind: 'balance-correction',
  categoryId: null,
  title: 'Balance correction',
  amount: 5000 as never,
  note: 'Counted',
});

async function open(rowName: string, entries = [CORRECTION], closed = false) {
  const rendered = renderApp({
    path: '/entries',
    seed: [...ONBOARDED, ...entrySeed(entries), ...(closed ? [CLOSE_CASH] : [])],
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await user.click(await screen.findByRole('button', { name: new RegExp(rowName) }));
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Amount');
  return { ...rendered, user, dialog };
}

describe('Balance Correction editor', () => {
  it('shows its banner and title and lets only the date and note change', async () => {
    const { dialog, user } = await open('Balance correction');
    expect(
      within(dialog).getByText(
        'To change the amount, delete this correction and use Correct balance again.',
      ),
    ).toBeVisible();
    expect(within(dialog).getByText('Balance correction')).toBeVisible();
    expect(within(dialog).queryByRole('tab', { name: 'Expense' })).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('Amount')).toBeDisabled();
    expect(within(dialog).getByLabelText('Title (optional)')).toBeDisabled();
    expect(within(dialog).getByRole('combobox', { name: 'Account' })).toBeDisabled();
    // A Balance Correction has no Category and no refund (02 §4.4.3).
    expect(within(dialog).queryByRole('group', { name: 'Category' })).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole('switch', { name: 'This is a refund' }),
    ).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'More options' }));
    expect(within(dialog).getByLabelText('Note (optional)')).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: 'Today' })).toBeEnabled();
  });

  it("puts back a Balance Correction's original date and keeps its time", async () => {
    const withTime = testEntry({
      kind: 'balance-correction',
      categoryId: null,
      title: 'Balance correction',
      amount: 5000 as never,
      timeOfDay: 9 * 3600,
    });
    const { dialog, user } = await open('Balance correction', [withTime]);
    const original = within(dialog).getByRole('button', { name: 'Use original date' });
    // Visible and enabled: the date can change; the time cannot.
    expect(original).toBeEnabled();
    expect(within(dialog).getByLabelText('Time')).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Yesterday' }));
    // Changed: Cancel would now ask. Putting the date back makes the editor clean again.
    await user.click(original);
    expect(within(dialog).getByLabelText('Time')).toHaveValue('09:00');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).not.toBeInTheDocument();
  });

  it('disables Use original date on a closed Balance Correction but keeps it visible', async () => {
    const { dialog } = await open('Balance correction', [CORRECTION], true);
    expect(within(dialog).getByRole('button', { name: 'Use original date' })).toBeDisabled();
  });

  it('saves a new note and date but keeps the amount, Account and Category empty', async () => {
    const { dialog, user } = await open('Balance correction');
    await user.click(within(dialog).getByRole('button', { name: 'More options' }));
    const note = within(dialog).getByLabelText('Note (optional)');
    await user.clear(note);
    await user.type(note, 'Recounted');
    await user.click(within(dialog).getByRole('button', { name: 'Yesterday' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /Balance correction/ }));
    const reopened = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(await within(reopened).findByLabelText('Amount')).toHaveValue('50.00');
    expect(within(reopened).getByRole('combobox', { name: 'Account' })).toHaveTextContent('Cash');
    await user.click(within(reopened).getByRole('button', { name: 'More options' }));
    expect(within(reopened).getByLabelText('Note (optional)')).toHaveValue('Recounted');
  });
});

describe('Balance Correction date (ADR 0014)', () => {
  const FUTURE = "A counted balance can't be in the future.";

  it('refuses a date after today under the Date field and saves nothing', async () => {
    const { dialog, user } = await open('Balance correction');
    fireEvent.change(within(dialog).getByLabelText('Pick a date'), {
      target: { value: '2026-12-13' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const field = within(dialog).getByRole('group', { name: 'Date' });
    expect(await within(field).findByText(FUTURE)).toBeVisible();
    expect(dialog).toBeInTheDocument();
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
  });

  it('still saves a new note on one already dated in the future', async () => {
    const ahead = { ...CORRECTION, occurredOn: '2027-01-10' as CivilDate };
    const { dialog, user } = await open('Balance correction', [ahead]);
    await user.click(within(dialog).getByRole('button', { name: 'More options' }));
    await user.type(within(dialog).getByLabelText('Note (optional)'), ' twice');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
  });
});

describe('Closed Account Entry editor', () => {
  it('names the corner button Close editor and the footer button Close', async () => {
    const { dialog, router, user } = await open('Lunch', [testEntry({ title: 'Lunch' })], true);
    expect(
      within(dialog).getByText('Cash is a Closed Account. Its entries are read-only history.'),
    ).toBeVisible();
    expect(within(dialog).getByLabelText('Amount')).toBeDisabled();
    expect(within(dialog).getByLabelText('Title (optional)')).toBeDisabled();
    // A Closed Account's Entry has no Expense / Income / Transfer tabs.
    expect(within(dialog).queryByRole('tab')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('switch', { name: 'This is a refund' })).toBeDisabled();
    expect(within(dialog).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    // The corner X stays (03 §2.3.2); the footer Close is the one with visible text.
    expect(within(dialog).getAllByRole('button', { name: 'Close' })).toHaveLength(1);
    expect(within(dialog).getAllByRole('button', { name: 'Close editor' })).toHaveLength(1);
    await user.click(within(dialog).getByText('Close', { selector: 'button' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
  });

  it('keeps a closed Balance Correction read-only, with its Balance correction title', async () => {
    const { dialog } = await open('Balance correction', [CORRECTION], true);
    expect(within(dialog).getByText(/is a Closed Account/)).toBeVisible();
    expect(within(dialog).getByText('Balance correction')).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
  });
});
