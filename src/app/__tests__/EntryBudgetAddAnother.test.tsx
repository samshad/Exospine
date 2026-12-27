import { type StartupResult } from '@/db';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const SEED = [
  budgetStatement(testBudget({ id: 'b-trip' as BudgetId, name: 'Japan trip', kind: 'manual' })),
  budgetStatement(testBudget({ id: 'b-auto' as BudgetId, name: 'Groceries cap', sortOrder: 1 })),
];

describe('Save & add another with Budget links', () => {
  it('keeps the Manual link and resets the exclusions (story 67)', async () => {
    const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
    const base = memoryStart([...ONBOARDED, ...SEED]);
    renderApp({
      path: '/entries/new?budget=b-trip',
      start: async () => {
        const result = await base();
        if (result.kind === 'ready') opened.push(result.database);
        return result;
      },
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    await user.type(await within(dialog).findByLabelText('Amount'), '10');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    await user.click(await within(dialog).findByRole('checkbox', { name: 'Groceries cap' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    });
    expect(within(dialog).getByText('Budget: Japan trip')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    expect(
      await within(dialog).findByRole('checkbox', { name: 'Groceries cap' }),
    ).not.toBeChecked();
    const rows = await opened[0]?.client.query<{ excluded_budget_ids: string }>(
      'SELECT excluded_budget_ids FROM entries',
    );
    expect(rows).toEqual([{ excluded_budget_ids: '["b-auto"]' }]);
  });
});
