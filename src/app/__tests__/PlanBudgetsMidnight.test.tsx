import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, CivilDate } from '@/domain';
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

const TRIP = testBudget({
  id: 'trip' as BudgetId,
  name: 'Trip',
  periodUnit: 'custom',
  startDate: '2026-11-01' as CivilDate,
  endDate: '2026-11-30' as CivilDate,
});

/** The block a heading starts. */
function groupOf(heading: HTMLElement): HTMLElement {
  const block = heading.closest('div');
  if (block === null) throw new Error('heading has no block');
  return block;
}

describe('Plan Budgets roll over at midnight (story 4)', () => {
  it('moves a Budget whose last day passes from the live list to Past budgets', async () => {
    renderApp({ path: '/plan', seed: [...ONBOARDED, budgetStatement(TRIP)] });
    expect(await screen.findByRole('link', { name: /Trip/ })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Past budgets' })).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    const past = groupOf(await screen.findByRole('heading', { name: 'Past budgets' }));
    expect(within(past).getByRole('link', { name: /Trip/ })).toBeVisible();
  });
});
