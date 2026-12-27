import {
  accountStatement,
  entrySeed,
  testAccount,
  testEntry,
  testTransferHalf,
} from '@/db/testing';
import type { StartupResult, Statement } from '@/db';
import type { AccountId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { UNDO_WINDOW_MS } from '@/shared/lib/undo-window';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const id = (value: string) => value as EntryId;
const closedAccount: Statement = accountStatement(
  testAccount({ id: 'old' as AccountId, name: 'Old card', sortOrder: 6, isClosed: true }),
);
const half = (idValue: string, direction: 'outflow' | 'inflow') =>
  testTransferHalf({
    id: id(idValue),
    transferGroup: 'g1',
    direction,
    accountId: (direction === 'outflow' ? 'default' : 'bank') as AccountId,
    amount: 2500 as MinorUnits,
    occurredOn: day('2026-12-09'),
  });

const ledger = (): Statement[] => [
  ...ONBOARDED,
  closedAccount,
  accountStatement(testAccount({ id: 'bank' as AccountId, name: 'Bank' })),
  ...entrySeed([
    testEntry({ id: id('a'), title: 'Costco run', occurredOn: day('2026-12-12') }),
    testEntry({
      id: id('b'),
      title: 'Paycheque',
      direction: 'inflow',
      categoryId: 'cat-salary' as CategoryId,
      occurredOn: day('2026-12-11'),
    }),
    half('out', 'outflow'),
    half('in', 'inflow'),
    testEntry({
      id: id('d'),
      title: 'Old dinner',
      accountId: 'old' as AccountId,
      occurredOn: day('2026-12-01'),
    }),
  ]),
];

function open() {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart(ledger());
  renderApp({
    path: '/entries',
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const category = async (entry: string) =>
    (
      await opened[0]?.client.query<{ category_id: string }>(
        'SELECT category_id FROM entries WHERE id = ?',
        [entry],
      )
    )?.[0]?.category_id;
  const tick = (title: string) => screen.findByRole('checkbox', { name: `Select ${title}` });
  const openDialog = async () => {
    await user.click(await screen.findByRole('button', { name: 'Category' }));
    return screen.findByRole('dialog');
  };
  return { user, category, tick, openDialog, opened };
}

describe('Bulk Category from the Selection bar', () => {
  it('shows "N of M", the controls, and changes the category with a skip line', async () => {
    const { user, category, tick, openDialog } = open();
    await user.click(await tick('Costco run'));
    await user.click(await tick('Old dinner'));
    const dialog = await openDialog();
    expect(within(dialog).getByText('Change category · 1 of 2')).toBeVisible();
    expect(within(dialog).getByRole('radio', { name: 'Expense', checked: true })).toBeVisible();
    expect(within(dialog).getByRole('radio', { name: 'Income' })).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Change' })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Dining Out' }));
    await user.click(within(dialog).getByRole('button', { name: 'Change' }));
    expect(
      await screen.findByText('1 changed to Dining Out. 1 entry on a closed account skipped.'),
    ).toBeVisible();
    expect(await category('a')).toBe('cat-dining-out');
    expect(await category('d')).toBe('cat-groceries');
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => {
      expect(screen.queryByText(/ selected/)).toBeNull();
    });
  });

  it('counts a Transfer once and skips it, then closed rows', async () => {
    const { user, tick, openDialog } = open();
    await user.click(await tick('Costco run'));
    await user.click(screen.getByRole('button', { name: 'Select all' }));
    await waitFor(() => {
      expect(screen.getByText(/^4 selected/)).toBeInTheDocument();
    });
    const dialog = await openDialog();
    expect(within(dialog).getByText('Change category · 2 of 4')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Transport' }));
    await user.click(within(dialog).getByRole('button', { name: 'Change' }));
    expect(await screen.findByText('1 entry will become a refund of Transport.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Change' }));
    expect(
      await screen.findByText(
        '2 changed to Transport. 1 entry on a closed account skipped. 1 transfer skipped.',
      ),
    ).toBeVisible();
  });

  it('opens on the Kind of the first eligible row', async () => {
    const { user, tick, openDialog } = open();
    await user.click(await tick('Paycheque'));
    const dialog = await openDialog();
    expect(within(dialog).getByRole('radio', { name: 'Income', checked: true })).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Salary' })).toBeVisible();
  });

  it('asks "Make refunds?" and writes only after Change', async () => {
    const { user, category, tick, openDialog } = open();
    await user.click(await tick('Costco run'));
    const dialog = await openDialog();
    await user.click(within(dialog).getByRole('radio', { name: 'Income' }));
    await user.click(within(dialog).getByRole('button', { name: 'Salary' }));
    await user.click(within(dialog).getByRole('button', { name: 'Change' }));
    expect(await screen.findByText('Make refunds?')).toBeVisible();
    expect(screen.getByText('1 entry will become a refund of Salary.')).toBeVisible();
    expect(await category('a')).toBe('cat-groceries');
    await user.click(screen.getByRole('button', { name: 'Change' }));
    expect(await screen.findByText('1 changed to Salary.')).toBeVisible();
    expect(await category('a')).toBe('cat-salary');
  });

  it('Cancel on "Make refunds?" goes back to the pick and writes nothing', async () => {
    const { user, category, tick, openDialog } = open();
    await user.click(await tick('Costco run'));
    const dialog = await openDialog();
    await user.click(within(dialog).getByRole('radio', { name: 'Income' }));
    await user.click(within(dialog).getByRole('button', { name: 'Salary' }));
    await user.click(within(dialog).getByRole('button', { name: 'Change' }));
    await screen.findByText('Make refunds?');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    const back = screen.getByRole('dialog');
    expect(within(back).getByText('Change category · 1 of 1')).toBeVisible();
    expect(within(back).getByRole('radio', { name: 'Income', checked: true })).toBeVisible();
    expect(within(back).getByRole('button', { name: 'Salary', pressed: true })).toBeVisible();
    expect(await category('a')).toBe('cat-groceries');
    await user.click(within(back).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await category('a')).toBe('cat-groceries');
  });

  it('says "Nothing changed." with the skip line when nothing is eligible', async () => {
    const { user, tick } = open();
    await user.click(await tick('Old dinner'));
    await user.click(await screen.findByRole('button', { name: 'Category' }));
    expect(
      await screen.findByText('Nothing changed. 1 entry on a closed account skipped.'),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(/^1 selected/)).toBeVisible();
  });

  it('Undo within 5 seconds restores the category', async () => {
    const { user, category, tick, openDialog } = open();
    await user.click(await tick('Costco run'));
    const dialog = await openDialog();
    await user.click(within(dialog).getByRole('button', { name: 'Transport' }));
    await user.click(within(dialog).getByRole('button', { name: 'Change' }));
    await screen.findByText('1 changed to Transport.');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await category('a')).toBe('cat-groceries');
    });
  });

  it('drops Undo after 5 seconds and keeps the change', async () => {
    const { user, category, tick, openDialog } = open();
    await user.click(await tick('Costco run'));
    const dialog = await openDialog();
    await user.click(within(dialog).getByRole('button', { name: 'Transport' }));
    await user.click(within(dialog).getByRole('button', { name: 'Change' }));
    await screen.findByText('1 changed to Transport.');
    act(() => {
      vi.advanceTimersByTime(UNDO_WINDOW_MS + 1000);
    });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    });
    expect(await category('a')).toBe('cat-transport');
  });

  it('shows the Undo failure text when a row changed since', async () => {
    const { user, tick, openDialog, opened } = open();
    await user.click(await tick('Costco run'));
    const dialog = await openDialog();
    await user.click(within(dialog).getByRole('button', { name: 'Transport' }));
    await user.click(within(dialog).getByRole('button', { name: 'Change' }));
    await screen.findByText('1 changed to Transport.');
    await opened[0]?.client.query(
      "UPDATE entries SET updated_at = updated_at + 99999 WHERE id = 'a'",
    );
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText("Couldn't undo. Some entries changed since.")).toBeVisible();
  });

  it('shows no failure text while the change is retrying, and keeps the selection', async () => {
    const { user, tick, openDialog, opened } = open();
    await user.click(await tick('Costco run'));
    await opened[0]?.client.query(
      "CREATE TRIGGER refuse BEFORE UPDATE ON entries BEGIN SELECT RAISE(ABORT, 'disk full'); END",
    );
    const dialog = await openDialog();
    await user.click(within(dialog).getByRole('button', { name: 'Transport' }));
    await user.click(within(dialog).getByRole('button', { name: 'Change' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText('Could not change the category.')).toBeNull();
    expect(screen.getByText(/^1 selected/)).toBeVisible();
  });
});
