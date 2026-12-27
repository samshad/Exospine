import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, CivilDate } from '@/domain';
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

describe('Budget detail rolls over at midnight (story 59)', () => {
  it('moves to the next period when the last day passes', async () => {
    renderApp({
      path: '/plan/budgets/food',
      seed: [
        ...ONBOARDED,
        budgetStatement(
          testBudget({
            id: 'food' as BudgetId,
            name: 'Food',
            startDate: '2026-11-01' as CivilDate,
          }),
        ),
      ],
    });
    expect(await screen.findByText('From Nov 1, 2026 \u2013 Nov 30, 2026')).toBeVisible();
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(await screen.findByText('From Dec 1, 2026 \u2013 Dec 31, 2026')).toBeVisible();
  });
});
