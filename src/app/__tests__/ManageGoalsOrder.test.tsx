import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { GoalId } from '@/domain';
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

const named = (id: string, name: string, sortOrder: number, isArchived = false, isPinned = false) =>
  goalStatement(testGoal({ id: id as GoalId, name, sortOrder, isArchived, isPinned }));
const SEED = [
  ...ONBOARDED,
  named('a', 'Alpha', 1),
  named('b', 'Bravo', 2),
  named('c', 'Charlie', 3),
  named('z', 'Zulu', 4, true),
];

const names = () =>
  screen
    .getAllByRole('button', { name: /^Reorder / })
    .map((handle) => handle.getAttribute('aria-label')?.replace('Reorder ', '') ?? '');

function setup(seed = SEED) {
  const c = controlledStart(seed);
  const view = renderApp({ path: '/plan/goals', start: c.start });
  return { ...view, c, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

function moveDown(name: string) {
  const row = screen.getByRole('button', { name: `Reorder ${name}` }).closest('li');
  if (row === null) throw new Error('no row');
  return within(row).getByRole('button', { name: 'Move down' });
}

const saved = () =>
  waitFor(() => {
    expect(screen.queryByText(/not saved/)).toBeNull();
  });

describe('Manage goals order (story 13)', () => {
  it('lists the active Goals in their saved order, with a handle on each', async () => {
    setup();
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    expect(names()).toEqual(['Alpha', 'Bravo', 'Charlie']);
  });

  it('saves a move at once, keeps it after leaving, and Plan follows', async () => {
    const { user, router } = setup();
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    await user.click(moveDown('Alpha'));
    expect(names()).toEqual(['Bravo', 'Alpha', 'Charlie']);
    await saved();
    await act(() => router.navigate('/plan'));
    const region = await screen.findByRole('region', { name: 'Goals' });
    await within(region).findByRole('link', { name: /Bravo/ });
    expect(
      within(region)
        .getAllByRole('link', { name: /Alpha|Bravo|Charlie/ })
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/plan/goals/b', '/plan/goals/a', '/plan/goals/c']);
    await act(() => router.navigate('/plan/goals'));
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    expect(names()).toEqual(['Bravo', 'Alpha', 'Charlie']);
  });

  it('keeps a Goal moved above one shown on Overview, after leaving the page', async () => {
    const { user, router } = setup([
      ...ONBOARDED,
      named('a', 'Alpha', 1, false, true),
      named('b', 'Bravo', 2),
    ]);
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    await user.click(moveDown('Alpha'));
    await saved();
    await act(() => router.navigate('/plan'));
    await screen.findByRole('region', { name: 'Goals' });
    await act(() => router.navigate('/plan/goals'));
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    expect(names()).toEqual(['Bravo', 'Alpha']);
  });

  it('keeps the place of a Goal when Show on Overview is switched on', async () => {
    const { user, router } = setup();
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    await act(() => router.navigate('/plan/goals/c/edit'));
    await user.click(await screen.findByRole('button', { name: /More options/ }));
    await user.click(screen.getByRole('switch', { name: 'Show on Overview' }));
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await act(() => router.navigate('/plan/goals'));
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    expect(names()).toEqual(['Alpha', 'Bravo', 'Charlie']);
  });

  it('drops a row onto another with drag and drop', async () => {
    setup();
    const handle = await screen.findByRole('button', { name: 'Reorder Charlie' });
    const target = screen.getByRole('button', { name: 'Reorder Alpha' }).closest('li');
    if (target === null) throw new Error('no row');
    const data = { setData: vi.fn(), effectAllowed: '' };
    fireEvent.dragStart(handle, { dataTransfer: data });
    fireEvent.dragOver(target, { dataTransfer: data });
    fireEvent.drop(target, { dataTransfer: data });
    expect(names()).toEqual(['Charlie', 'Alpha', 'Bravo']);
    await saved();
  });

  it('holds the new order on screen while the write has not finished', async () => {
    const { c, user } = setup();
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    const release = c.holdWrites();
    await user.click(moveDown('Alpha'));
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(names()).toEqual(['Bravo', 'Alpha', 'Charlie']);
    release();
    await saved();
    expect(names()).toEqual(['Bravo', 'Alpha', 'Charlie']);
  });

  it('moves a Goal past the rows a search hides, in the full order', async () => {
    const { user } = setup();
    await screen.findByRole('button', { name: 'Reorder Alpha' });
    const box = screen.getByRole('textbox', { name: 'Search goals...' });
    await user.type(box, 'r');
    expect(names()).toEqual(['Bravo', 'Charlie']);
    await user.click(moveDown('Bravo'));
    await user.clear(box);
    expect(names()).toEqual(['Alpha', 'Charlie', 'Bravo']);
    await saved();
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
