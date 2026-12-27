import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, CivilDate } from '@/domain';
import { screen } from '@testing-library/react';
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
  testBudget({ id: 'food' as BudgetId, name: 'Food', startDate: '2026-12-01' as CivilDate }),
);

describe('Budget editor failures (story 34)', () => {
  it('shows the failure text when the save was not kept', async () => {
    const c = controlledStart([...ONBOARDED]);
    renderApp({ path: '/plan/budgets/new', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByRole('dialog', { name: 'New budget' });
    await user.type(screen.getByLabelText('Budget name'), 'Fuel');
    await user.type(screen.getByLabelText('Amount'), '90');
    c.stop();
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText("Couldn't save Fuel. Nothing was changed.")).toBeVisible();
    expect(screen.queryByText('Saved.')).toBeNull();
  });

  it('shows the failure text when the delete was not kept', async () => {
    const c = controlledStart([...ONBOARDED, FOOD]);
    renderApp({ path: '/plan/budgets/food/edit', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByRole('dialog', { name: 'Edit budget' });
    c.stop();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Could not delete "Food"')).toBeVisible();
  });
});
