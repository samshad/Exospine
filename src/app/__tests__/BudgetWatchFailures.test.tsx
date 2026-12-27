import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, CivilDate } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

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

const FOOD = budgetStatement(
  testBudget({ id: 'food' as BudgetId, name: 'Food', startDate: '2026-10-01' as CivilDate }),
);

describe('Watch categories failures (story 105)', () => {
  it('shows the failure text when the choice was not kept', async () => {
    const c = controlledStart([...ONBOARDED, FOOD]);
    renderApp({ path: '/plan/budgets/food/history', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Watch categories' }));
    const dialog = await screen.findByRole('dialog', { name: 'Watch categories' });
    await user.click(within(dialog).getByRole('checkbox', { name: 'Groceries' }));
    c.stop();
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(await screen.findByText("Couldn't save Food. Nothing was changed.")).toBeVisible();
  });
});
