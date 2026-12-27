import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { Budget, BudgetId, CivilDate } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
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

const start = '2026-12-01' as CivilDate;
const named = (id: string, name: string, sortOrder: number, more: Partial<Budget> = {}) =>
  budgetStatement(testBudget({ id: id as BudgetId, name, sortOrder, startDate: start, ...more }));
const SEED = [
  ...ONBOARDED,
  named('food', 'Food', 1),
  named('fun', 'Fun', 2),
  named('old', 'Old trip', 3, { isArchived: true }),
];

function setup(seed = SEED) {
  const c = controlledStart(seed);
  renderApp({ path: '/plan/budgets', start: c.start });
  return { c, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

function rowOf(name: string): HTMLElement {
  const row = screen.getByRole('link', { name }).closest('li');
  if (row === null) throw new Error(`no row for ${name}`);
  return row;
}

async function openArchived(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Archived budgets' }));
}

describe('Manage budgets row actions (stories 30, 33, 34)', () => {
  it('archives at once with an Undo that restores it', async () => {
    const { user } = setup();
    await screen.findByRole('link', { name: 'Food' });
    await user.click(within(rowOf('Food')).getByRole('button', { name: 'Archive budget' }));
    expect(await screen.findByText('Food archived')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Food' })).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('link', { name: 'Food' })).toBeVisible();
  });

  it('restores an archived Budget with a plain toast', async () => {
    const { user } = setup();
    await openArchived(user);
    await user.click(within(rowOf('Old trip')).getByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Old trip restored')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Archived budgets' })).toBeNull();
    });
    expect(await screen.findByRole('link', { name: 'Old trip' })).toBeVisible();
  });

  it('deletes at once, with no question, and Undo brings the Budget back', async () => {
    const { user } = setup();
    await screen.findByRole('link', { name: 'Food' });
    await user.click(within(rowOf('Food')).getByRole('button', { name: 'Delete budget' }));
    expect(await screen.findByText('Moved "Food" to Recently Deleted')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Food' })).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('link', { name: 'Food' })).toBeVisible();
  });

  it('deletes an archived Budget from its row too', async () => {
    const { user } = setup();
    await openArchived(user);
    await user.click(within(rowOf('Old trip')).getByRole('button', { name: 'Delete budget' }));
    expect(await screen.findByText('Moved "Old trip" to Recently Deleted')).toBeVisible();
  });

  it('shows the failure text when the delete was not kept', async () => {
    const { c, user } = setup();
    await screen.findByRole('link', { name: 'Food' });
    c.stop();
    await user.click(within(rowOf('Food')).getByRole('button', { name: 'Delete budget' }));
    expect(await screen.findByText('Could not delete "Food"')).toBeVisible();
    expect(screen.queryByText(/Moved "Food"/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Food' })).toBeVisible();
  });

  it('shows the failure text when the archive was not kept', async () => {
    const { c, user } = setup();
    await screen.findByRole('link', { name: 'Food' });
    c.stop();
    await user.click(within(rowOf('Food')).getByRole('button', { name: 'Archive budget' }));
    expect(await screen.findByText("Couldn't archive Food. Nothing was changed.")).toBeVisible();
  });

  it('shows the failure text when the restore was not kept', async () => {
    const { c, user } = setup();
    await openArchived(user);
    c.stop();
    await user.click(within(rowOf('Old trip')).getByRole('button', { name: 'Restore' }));
    expect(
      await screen.findByText("Couldn't restore Old trip. Nothing was changed."),
    ).toBeVisible();
  });

  it('shows no failure text while the delete is retrying', async () => {
    const failDeletes = {
      sql: "CREATE TRIGGER t BEFORE DELETE ON budgets BEGIN SELECT RAISE(ABORT, 'disk full'); END",
      params: [],
    };
    const { user } = setup([...SEED, failDeletes]);
    await screen.findByRole('link', { name: 'Food' });
    await user.click(within(rowOf('Food')).getByRole('button', { name: 'Delete budget' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText('Could not delete "Food"')).toBeNull();
    expect(screen.queryByText(/Moved "Food"/)).toBeNull();
  });

  it('closes quietly, with no toast, when another tab already deleted the Budget', async () => {
    const { c, user } = setup();
    await screen.findByRole('link', { name: 'Food' });
    await c.write([{ sql: "DELETE FROM budgets WHERE id = 'food'", params: [] }]);
    await user.click(within(rowOf('Food')).getByRole('button', { name: 'Delete budget' }));
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Food' })).toBeNull();
    });
    expect(screen.queryByText(/Moved "Food"/)).toBeNull();
    expect(screen.queryByText('Could not delete "Food"')).toBeNull();
  });
});
