import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { StartupResult } from '@/db';
import type { AccountId, CivilDate, EntryId, GoalId, MinorUnits } from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
const seed = [
  ...ONBOARDED,
  goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' })),
  ...entrySeed(
    ['a', 'b', 'c'].map((id) =>
      testEntry({
        id: id as EntryId,
        title: `Deposit ${id}`,
        goalId: 'g1',
        direction: 'inflow',
        categoryId: null,
        occurredOn: '2026-12-05' as CivilDate,
        amount: 1000 as MinorUnits,
      }),
    ),
  ),
];

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

/** Two Transfers into the Goal: each is one selected row though it has two halves. */
const transfers = [
  ...seed,
  accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
  accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings' })),
  ...['t1', 't2'].flatMap((group) =>
    entrySeed(
      testTransfer(group, 'chq' as AccountId, 'sav' as AccountId, {
        title: `Move ${group}`,
        goalId: 'g1',
        occurredOn: '2026-12-06' as CivilDate,
        amount: 500 as MinorUnits,
      }),
    ),
  ),
];

function open(base = memoryStart(seed)) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  renderApp({ path: '/plan/goals/g1', start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const tick = (id: string) => screen.findByRole('checkbox', { name: `Select Deposit ${id}` });
  const linked = async (id: string) =>
    (
      await opened[0]?.client.query<{ goal_id: string | null }>(
        `SELECT goal_id FROM entries WHERE id = '${id}'`,
      )
    )?.[0]?.goal_id;
  const halves = async () =>
    await opened[0]?.client.query<{ transfer_group: string; goal_id: string | null }>(
      "SELECT transfer_group, goal_id FROM entries WHERE transfer_group IN ('t1', 't2') ORDER BY transfer_group",
    );
  return { user, tick, linked, halves };
}
const REMOVE = { name: 'Remove from this goal' };

describe('Remove from this goal (story 28)', () => {
  it('removes the ticked rows, toasts and Undo links them back', async () => {
    const { user, tick, linked } = open();
    await user.click(await tick('a'));
    await user.click(await tick('b'));
    expect(await screen.findByText(/^2 selected/)).toBeVisible();
    await user.click(await screen.findByRole('button', REMOVE));
    expect(await screen.findByText('Removed 2 entries from this goal.')).toBeVisible();
    expect(await linked('a')).toBeNull();
    expect(await linked('c')).toBe('g1');
    await waitFor(() => {
      expect(screen.queryByText(/ selected/)).toBeNull();
    });
    expect(screen.queryByText('Deposit a')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await linked('a')).toBe('g1');
    });
    expect(await screen.findByText('Deposit a')).toBeVisible();
  });

  it('selects and counts a Transfer once, though both halves are unlinked', async () => {
    const { user, halves } = open(memoryStart(transfers));
    await user.click(await screen.findByRole('checkbox', { name: 'Select Move t1' }));
    await user.click(await screen.findByRole('button', { name: 'Select all' }));
    expect(await screen.findByText(/^5 selected/)).toBeVisible();
    await user.click(await screen.findByRole('button', { name: 'Clear' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Select Move t1' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Select Move t2' }));
    expect(await screen.findByText(/^2 selected/)).toBeVisible();
    await user.click(await screen.findByRole('button', REMOVE));
    expect(await screen.findByText('Removed 2 entries from this goal.')).toBeVisible();
    expect(await halves()).toEqual([
      { transfer_group: 't1', goal_id: null },
      { transfer_group: 't1', goal_id: null },
      { transfer_group: 't2', goal_id: null },
      { transfer_group: 't2', goal_id: null },
    ]);
  });

  it('Select all picks every linked Entry', async () => {
    const { user, tick } = open();
    await user.click(await tick('a'));
    await user.click(await screen.findByRole('button', { name: 'Select all' }));
    expect(await screen.findByText(/^3 selected/)).toBeVisible();
  });

  it('Clear and Escape empty the selection', async () => {
    const { user, tick } = open();
    await user.click(await tick('a'));
    await user.click(await screen.findByRole('button', { name: 'Clear' }));
    await waitFor(() => {
      expect(screen.queryByText(/ selected/)).toBeNull();
    });
    await user.click(await tick('b'));
    expect(await screen.findByText(/^1 selected/)).toBeVisible();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByText(/ selected/)).toBeNull();
    });
  });

  it('a row tap toggles the row while a selection exists instead of opening the Entry', async () => {
    const { user, tick } = open();
    await user.click(await tick('a'));
    await user.click(await screen.findByText('Deposit b'));
    expect(await screen.findByText(/^2 selected/)).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the failure text and keeps the selection when the write is refused (ADR 0024)', async () => {
    const { start, stop } = controlledStart(seed);
    const { user, tick, linked } = open(start);
    await user.click(await tick('a'));
    stop();
    await user.click(await screen.findByRole('button', REMOVE));
    expect(
      await screen.findByText("Couldn't remove the entries from this goal. Nothing was changed."),
    ).toBeVisible();
    expect(screen.getByText(/^1 selected/)).toBeVisible();
    expect(await linked('a')).toBe('g1');
  });
});
