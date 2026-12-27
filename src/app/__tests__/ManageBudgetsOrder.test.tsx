import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { Budget, BudgetId, CivilDate } from '@/domain';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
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
  named('a', 'Alpha', 1),
  named('b', 'Bravo', 2),
  named('c', 'Charlie', 3),
  named('z', 'Zulu', 4, { isArchived: true }),
];

function names(): string[] {
  return screen
    .getAllByRole('button', { name: /^Reorder / })
    .map((handle) => handle.getAttribute('aria-label')?.replace('Reorder ', '') ?? '');
}

function setup() {
  const c = controlledStart(SEED);
  const view = renderApp({ path: '/plan/budgets', start: c.start });
  return { ...view, c, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

function moveDown(name: string) {
  const row = screen.getByRole('button', { name: `Reorder ${name}` }).closest('li');
  if (row === null) throw new Error('no row');
  return within(row).getByRole('button', { name: 'Move down' });
}

describe('Manage budgets order (story 10)', () => {
  it('lists the active Budgets in their saved order, with a handle on each', async () => {
    setup();
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    expect(names()).toEqual(['Alpha', 'Bravo', 'Charlie']);
  });

  it('saves a move at once and keeps it after leaving and coming back', async () => {
    const { user, router } = setup();
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    await user.click(moveDown('Alpha'));
    expect(names()).toEqual(['Bravo', 'Alpha', 'Charlie']);
    await waitFor(() => {
      expect(screen.queryByText(/not saved/)).toBeNull();
    });
    await act(() => router.navigate('/plan'));
    await act(() => router.navigate('/plan/budgets'));
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    expect(names()).toEqual(['Bravo', 'Alpha', 'Charlie']);
  });

  it('drops a row onto another with drag and drop', async () => {
    const { user } = setup();
    const handle = await screen.findByRole('button', { name: 'Reorder Charlie' });
    const target = screen.getByRole('button', { name: 'Reorder Alpha' }).closest('li');
    if (target === null) throw new Error('no row');
    const data = { setData: vi.fn(), effectAllowed: '' };
    fireEvent.dragStart(handle, { dataTransfer: data });
    fireEvent.dragOver(target, { dataTransfer: data });
    fireEvent.drop(target, { dataTransfer: data });
    expect(names()).toEqual(['Charlie', 'Alpha', 'Bravo']);
    await user.click(moveDown('Charlie'));
    expect(names()).toEqual(['Alpha', 'Charlie', 'Bravo']);
  });

  it('holds the new order on screen while the write has not finished', async () => {
    const { c, user } = setup();
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    const release = c.holdWrites();
    await user.click(moveDown('Alpha'));
    expect(names()).toEqual(['Bravo', 'Alpha', 'Charlie']);
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(names()).toEqual(['Bravo', 'Alpha', 'Charlie']);
    release();
    await waitFor(() => {
      expect(screen.queryByText(/not saved/)).toBeNull();
    });
    expect(names()).toEqual(['Bravo', 'Alpha', 'Charlie']);
  });

  it('moves a Budget past the rows a search hides, in the full order', async () => {
    const { user, router } = setup();
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    await user.type(screen.getByRole('textbox', { name: 'Search budgets...' }), 'a');
    // Alpha, Bravo and Charlie all hold an "a"; narrow to Alpha and Charlie.
    await user.type(screen.getByRole('textbox', { name: 'Search budgets...' }), 'l');
    expect(names()).toEqual(['Alpha']);
    await user.clear(screen.getByRole('textbox', { name: 'Search budgets...' }));
    await user.type(screen.getByRole('textbox', { name: 'Search budgets...' }), 'r');
    expect(names()).toEqual(['Bravo', 'Charlie']);
    await user.click(moveDown('Bravo'));
    await user.clear(screen.getByRole('textbox', { name: 'Search budgets...' }));
    expect(names()).toEqual(['Alpha', 'Charlie', 'Bravo']);
    await act(() => router.navigate('/plan'));
  });

  it('shows the plain failure text and puts the saved order back when the order was not kept', async () => {
    const { c, user } = setup();
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    c.stop();
    await user.click(moveDown('Alpha'));
    expect(await screen.findByText("Couldn't save the new order. Try again.")).toBeVisible();
    await waitFor(() => {
      expect(names()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    });
  });
});
