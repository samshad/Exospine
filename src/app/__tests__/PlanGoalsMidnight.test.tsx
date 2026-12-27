import { entrySeed, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { CivilDate, EntryId, GoalId, MinorUnits } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-01T03:58:00Z')); // Nov 30, 23:58 in Halifax
});
afterEach(() => {
  vi.useRealTimers();
});

const TRIP = testGoal({
  id: 'trip' as GoalId,
  name: 'Trip',
  targetDate: '2026-12-31' as CivilDate,
});

describe('Plan Goals roll over at midnight (story 31)', () => {
  it('moves the deadline status and the pace hint to the new day', async () => {
    renderApp({
      path: '/plan',
      seed: [
        ...ONBOARDED,
        goalStatement(TRIP),
        ...entrySeed([
          testEntry({
            id: 'd1' as EntryId,
            goalId: 'trip',
            direction: 'inflow',
            categoryId: null,
            amount: 25000 as MinorUnits,
          }),
        ]),
      ],
    });
    const link = await screen.findByRole('link', { name: /Trip/ });
    const card = link.closest('li');
    if (card === null) throw new Error('link is not in a card');
    expect(await within(card).findByText('31 days left')).toBeVisible();
    expect(within(card).getByText('About $375.00 CAD/mo for 2 months')).toBeVisible();

    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(await within(card).findByText('30 days left')).toBeVisible();
    expect(within(card).getByText('About $750.00 CAD/mo for 1 month')).toBeVisible();
  });
});
