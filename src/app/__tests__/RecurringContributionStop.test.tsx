import type { SqlValue, StartupResult } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, CivilDate, EntryId, GoalId, MinorUnits } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const SAVINGS = accountStatement(
  testAccount({ id: 'sav' as AccountId, name: 'Savings', sortOrder: 6 }),
);
// 900.00 of the 1000.00 target: 100.00 left.
const SAVED = testEntry({
  id: 'dep-1' as EntryId,
  goalId: 'g1',
  direction: 'inflow',
  categoryId: null,
  occurredOn: '2026-12-05' as CivilDate,
  amount: 90000 as MinorUnits,
});

describe('Recurring contribution that reaches the Goal at save (story 42)', () => {
  it('stops the series, says so, and schedules no next occurrence', async () => {
    const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
    const base = memoryStart([
      ...ONBOARDED,
      goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' })),
      SAVINGS,
      ...entrySeed([SAVED]),
    ]);
    renderApp({
      path: '/plan/goals/g1/edit',
      from: '/plan/goals',
      start: async () => {
        const result = await base();
        if (result.kind === 'ready') opened.push(result.database);
        return result;
      },
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    await user.click(await screen.findByRole('button', { name: 'Recurring contribution' }));
    const d = await screen.findByRole('dialog', { name: 'Recurring contribution' });
    await user.click(await within(d).findByRole('combobox', { name: 'To' }));
    await user.click(await screen.findByRole('option', { name: /Savings/ }));
    await user.type(within(d).getByLabelText('Amount per contribution'), '100');
    await user.click(within(d).getByRole('button', { name: /^Save$/ }));

    expect(
      await screen.findByText(
        'Recurring contribution saved. Goal reached: no more contributions scheduled.',
      ),
    ).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Recurring contribution' })).toBeNull();
    });
    const rows =
      (await opened[0]?.client.query<Record<string, SqlValue>>(
        "SELECT status FROM entries WHERE goal_id = 'g1' AND id <> 'dep-1'",
      )) ?? [];
    // The two posted halves of the first payment; no scheduled next occurrence.
    expect(rows.map((row) => row.status)).toEqual(['posted', 'posted']);
  });
});
