import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { CivilDate, GoalId } from '@/domain';
import { act, screen } from '@testing-library/react';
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

describe('Goal page rolls over at midnight (story 31)', () => {
  it('moves the deadline status to the next day', async () => {
    renderApp({
      path: '/plan/goals/g1',
      seed: [
        ...ONBOARDED,
        goalStatement(
          testGoal({ id: 'g1' as GoalId, name: 'Trip', targetDate: '2026-12-05' as CivilDate }),
        ),
      ],
    });
    expect(await screen.findByText('5 days left')).toBeVisible();
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(await screen.findByText('4 days left')).toBeVisible();
  });
});
