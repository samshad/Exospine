import { type StartupResult } from '@/db';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { GoalId } from '@/domain';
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

const SEED = [goalStatement(testGoal({ id: 'g-trip' as GoalId, name: 'Holiday' }))];

describe('Save & add another with a Goal link', () => {
  it('keeps the Goal link on the next Entry (story 52)', async () => {
    const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
    const base = memoryStart([...ONBOARDED, ...SEED]);
    renderApp({
      path: '/entries/new',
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
    await user.click(await within(dialog).findByRole('combobox', { name: 'Goal' }));
    await user.click(await screen.findByRole('option', { name: 'Holiday' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    });
    expect(within(dialog).getByText('Taking out of: Holiday')).toBeVisible();
    expect(within(dialog).getByRole('combobox', { name: 'Goal' })).toHaveTextContent('Holiday');
    const rows = await opened[0]?.client.query<{ goal_id: string | null }>(
      'SELECT goal_id FROM entries',
    );
    expect(rows).toEqual([{ goal_id: 'g-trip' }]);
  });
});
