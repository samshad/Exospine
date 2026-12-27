import {
  accountStatement,
  entrySeed,
  testAccount,
  testEntry,
  testTransferHalf,
} from '@/db/testing';
import type { StartupResult, Statement } from '@/db';
import type { AccountId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { UNDO_WINDOW_MS } from '@/shared/lib/undo-window';
import { act, screen, waitFor } from '@testing-library/react';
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
const account = (name: string): Statement =>
  accountStatement(testAccount({ id: 'old' as AccountId, name, sortOrder: 6, isClosed: true }));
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
  account('Old card'),
  accountStatement(testAccount({ id: 'bank' as AccountId, name: 'Bank' })),
  ...entrySeed([
    testEntry({ id: id('a'), title: 'Costco run', occurredOn: day('2026-12-12') }),
    testEntry({ id: id('b'), title: 'Salary', occurredOn: day('2026-12-11') }),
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

function open(seed: Statement[] = ledger()) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart(seed);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  renderApp({ path: '/entries', start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const ids = async () =>
    (await opened[0]?.client.query<{ id: string }>('SELECT id FROM entries ORDER BY id'))?.map(
      (r) => r.id,
    ) ?? [];
  const binCount = async () =>
    (
      await opened[0]?.client.query<{ n: number }>('SELECT COUNT(*) AS n FROM recently_deleted')
    )?.[0]?.n ?? 0;
  const tick = (title: string) => screen.findByRole('checkbox', { name: `Select ${title}` });
  return { user, ids, binCount, tick, opened };
}

describe('Bulk Delete from the Selection bar', () => {
  it('deletes at once with no confirm, skips a closed account row, clears the selection', async () => {
    const { user, ids, binCount, tick } = open();
    await user.click(await tick('Costco run'));
    await user.click(await tick('Old dinner'));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(
      await screen.findByText('Deleted 1 entry. 1 entry on a closed account skipped.'),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await ids()).toEqual(['b', 'd', 'in', 'out']);
    expect(await binCount()).toBe(1);
    await waitFor(() => {
      expect(screen.queryByText(/ selected/)).toBeNull();
    });
  });

  it('counts a Transfer once and deletes both halves', async () => {
    const { user, ids, tick } = open();
    await user.click(await tick('Salary'));
    await user.click(screen.getByRole('button', { name: 'Select all' }));
    await waitFor(() => {
      expect(screen.getByText(/^4 selected/)).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(
      await screen.findByText(
        'Deleted 2 entries and 1 transfer (both sides). 1 entry on a closed account skipped.',
      ),
    ).toBeVisible();
    expect(await ids()).toEqual(['d']);
  });

  it('warns and offers no Undo when nothing is eligible', async () => {
    const { user, ids, tick } = open();
    await user.click(await tick('Old dinner'));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(
      await screen.findByText('Nothing deleted. Closed accounts are read-only history.'),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(await ids()).toHaveLength(5);
    // Nothing was deleted, so the selection stays (D20).
    expect(screen.getByText(/^1 selected/)).toBeVisible();
  });

  it('says "Nothing changed." when every selected row is already gone', async () => {
    const { user, binCount, tick, opened } = open();
    await user.click(await tick('Costco run'));
    await opened[0]?.client.query("DELETE FROM entries WHERE id = 'a'");
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Nothing changed.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(await binCount()).toBe(0);
  });

  it('Undo within 5 seconds restores the group', async () => {
    const { user, ids, binCount, tick } = open();
    await user.click(await tick('Costco run'));
    await user.click(await tick('Salary'));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await screen.findByText('Deleted 2 entries.');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await ids()).toHaveLength(5);
    });
    expect(await binCount()).toBe(0);
  });

  it('drops Undo after 5 seconds and keeps the delete', async () => {
    const { user, ids, tick } = open();
    await user.click(await tick('Costco run'));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await screen.findByText('Deleted 1 entry.');
    act(() => {
      vi.advanceTimersByTime(UNDO_WINDOW_MS + 1000);
    });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    });
    expect(await ids()).toHaveLength(4);
  });

  it('shows the Undo failure text when nothing is left to restore', async () => {
    const seed = ledger();
    const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
    const base = memoryStart(seed);
    renderApp({
      path: '/entries',
      start: async () => {
        const result = await base();
        if (result.kind === 'ready') opened.push(result.database);
        return result;
      },
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('checkbox', { name: 'Select Costco run' }));
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    await screen.findByText('Deleted 1 entry.');
    await opened[0]?.client.query('DELETE FROM recently_deleted');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(
      await screen.findByText("Couldn't undo. The entries are in Recently Deleted."),
    ).toBeVisible();
  });
});
