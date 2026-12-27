/** #714: the Scheduled page offers nothing that would pay or repeat a waiting Balance Correction. */
import type { StartupResult } from '@/db';
import { getAccountBalanceOn } from '@/db/repositories/account-stats-repository';
import { entrySeed, testEntry } from '@/db/testing';
import {
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type Direction,
  type Entry,
  type EntryId,
} from '@/domain';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const TODAY = '2026-12-12' as CivilDate;

const waitingCorrection = (direction: Direction) =>
  testEntry({
    id: 'c1' as EntryId,
    kind: 'balance-correction',
    categoryId: null,
    title: 'Balance correction',
    amount: 5000 as never,
    direction,
    status: 'scheduled',
    scheduleKind: 'repeating',
    dueOn: TODAY,
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: 'c1',
  });

const bill = testEntry({
  id: 'b1' as EntryId,
  title: 'Water',
  categoryId: null,
  status: 'scheduled',
  scheduleKind: 'upcoming',
  dueOn: TODAY,
});

async function open(entries: readonly Entry[]) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([...ONBOARDED, ...entrySeed(entries)]);
  renderApp({
    path: '/entries/scheduled',
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await screen.findByRole('button', { name: /Balance correction/ });
  const client = opened[0]?.client;
  if (client === undefined) throw new Error('not open');
  const state = async () => ({
    balance: await getAccountBalanceOn(client, DEFAULT_ACCOUNT_ID, TODAY),
    rows: await client.query<{ id: string; status: string }>(
      'SELECT id, status FROM entries ORDER BY id',
    ),
  });
  return { user, state };
}

describe('a waiting Balance Correction on the Scheduled page (#714)', () => {
  it.each(['outflow', 'inflow'] as const)(
    'is listed with its marker and no action, and a tap opens it (%s)',
    async (direction) => {
      const { user } = await open([waitingCorrection(direction)]);

      expect(screen.getByText("Can't be paid")).toBeInTheDocument();
      for (const name of ['Pay now', 'Receive', 'Skip']) {
        expect(screen.queryByRole('button', { name })).toBeNull();
      }
      expect(screen.getByRole('button', { name: 'Pay all due' })).toBeDisabled();

      await user.click(screen.getByRole('button', { name: /Balance correction/ }));
      expect(await screen.findByRole('dialog', { name: 'Edit entry' })).toBeInTheDocument();
    },
  );

  it('waits while Pay all due pays the bill beside it', async () => {
    const { user, state } = await open([waitingCorrection('outflow'), bill]);
    const before = await state();
    const payAll = screen.getByRole('button', { name: 'Pay all due' });
    await vi.waitFor(() => {
      expect(payAll).toBeEnabled();
    });

    await user.click(payAll);

    expect(await screen.findByText('Paid 1 entry. 1 could not be paid.')).toBeInTheDocument();
    expect(await state()).toEqual({
      balance: Number(before.balance) - bill.amount,
      rows: [
        { id: 'b1', status: 'posted' },
        { id: 'c1', status: 'scheduled' },
      ],
    });
  });
});
