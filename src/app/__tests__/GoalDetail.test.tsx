import { entrySeed, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { CivilDate, EntryId, Goal, GoalId, MinorUnits } from '@/domain';
import { act, screen } from '@testing-library/react';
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

const date = (text: string) => text as CivilDate;
const TRIP: Partial<Goal> = { id: 'g1' as GoalId, name: 'Trip' };
const deposit = (id: string, cents: number, extra = {}) =>
  testEntry({
    id: id as EntryId,
    title: `Deposit ${id}`,
    goalId: 'g1',
    direction: 'inflow',
    categoryId: null,
    occurredOn: date('2026-12-05'),
    amount: cents as MinorUnits,
    ...extra,
  });
const SAVED_PREF = {
  sql: "INSERT INTO device_preferences (key, value) VALUES ('goalTotalDisplay', 'saved')",
  params: [],
};

function open(
  goal: Partial<Goal>,
  entries: ReturnType<typeof entrySeed> = [],
  extra = [] as (typeof ONBOARDED)[number][],
) {
  return renderApp({
    path: `/plan/goals/${goal.id ?? 'g1'}`,
    seed: [...ONBOARDED, goalStatement(testGoal(goal)), ...entries, ...extra],
  });
}

describe('Goal detail (stories 24 to 29)', () => {
  it('shows kicker, name, Remaining headline, percent badge, meter and metric row (stories 24, 27)', async () => {
    open(TRIP, entrySeed([deposit('d1', 25000)]));
    expect(await screen.findByRole('heading', { name: 'Trip' })).toBeVisible();
    expect(screen.getByText('Goal')).toBeVisible();
    expect(await screen.findByRole('button', { name: /Remaining/ })).toHaveTextContent(
      '$750.00 CAD',
    );
    expect(screen.getByText('25%')).toBeVisible();
    expect(screen.getByRole('progressbar', { name: 'Trip' })).toBeVisible();
    expect(screen.getByText('Left')).toBeVisible();
    expect(screen.getByText('$250.00 CAD')).toBeVisible();
    expect(screen.getByText('1 entry')).toBeVisible();
    expect(screen.getByText('Deposit d1')).toBeVisible();
  });

  it('switches the hero to Saved on tap and remembers it (story 24)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const view = open(TRIP, entrySeed([deposit('d1', 25000)]));
    await user.click(await screen.findByRole('button', { name: /Remaining/ }));
    expect(await screen.findByRole('button', { name: /Saved/ })).toHaveTextContent('$250.00 CAD');
    const title = screen.getByRole('heading', { name: 'Trip' });

    await act(async () => {
      await view.router.navigate('/plan/goals');
    });
    expect(title).not.toBeInTheDocument();
    await act(async () => {
      await view.router.navigate('/plan/goals/g1');
    });
    expect(await screen.findByRole('button', { name: /Saved/ })).toHaveTextContent('$250.00 CAD');
    await user.click(await screen.findByRole('button', { name: /Saved/ }));
    expect(await screen.findByRole('button', { name: /Remaining/ })).toHaveTextContent(
      '$750.00 CAD',
    );
  });

  it('starts as Saved when the saved preference says so (story 24)', async () => {
    open(TRIP, entrySeed([deposit('d1', 25000)]), [SAVED_PREF]);
    expect(await screen.findByRole('button', { name: /Saved/ })).toHaveTextContent('$250.00 CAD');
  });

  it('shows the Goal reached badge and the meter marker at the end (story 24)', async () => {
    open(TRIP, entrySeed([deposit('d1', 100000)]));
    expect(await screen.findByText('Goal reached')).toBeVisible();
    expect(screen.getByText('100%')).toBeVisible();
    // The marker sits at 100 percent: a ratio of 1 would draw it at 1 percent.
    expect(document.querySelector('[style*="left: 100%"]')).not.toBeNull();
  });

  it.each([
    ['2026-12-15', '3 days left'],
    ['2026-12-13', '1 day left'],
    ['2026-12-12', 'Due today'],
    ['2026-12-10', 'Overdue by 2 days'],
  ])('shows the deadline status for %s (story 25)', async (target, text) => {
    open({ ...TRIP, targetDate: date(target) }, entrySeed([deposit('d1', 25000)]));
    expect(await screen.findByText(text)).toBeVisible();
  });

  it('shows no deadline status for a reached Goal or one with no date (story 25)', async () => {
    open({ ...TRIP, targetDate: date('2026-12-15') }, entrySeed([deposit('d1', 100000)]));
    await screen.findByText('Goal reached');
    expect(screen.queryByText(/days? left|Due today|Overdue/)).toBeNull();
  });

  it('opens Add Contribution as a Transfer with no amount when nothing was contributed (story 26)', async () => {
    open(TRIP);
    const link = await screen.findByRole('link', { name: 'Add Contribution' });
    expect(link).toHaveAttribute('href', '/entries/new?goal=g1&mode=transfer');
  });

  it('opens Edit on the editor address (story 24)', async () => {
    open(TRIP);
    expect(await screen.findByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/plan/goals/g1/edit',
    );
  });

  it('opens the Recurring contribution dialog from the empty Goal page (story 29)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open(TRIP);
    const button = await screen.findByRole('button', { name: 'Recurring contribution' });
    expect(button).toBeEnabled();
    await user.click(button);
    expect(await screen.findByRole('dialog', { name: 'Recurring contribution' })).toBeVisible();
    expect(screen.getByText('0 entries')).toBeVisible();
  });

  it('does not offer Recurring contribution once the Goal has Entries (story 29)', async () => {
    open(TRIP, entrySeed([deposit('d1', 25000)]));
    await screen.findByText('Deposit d1');
    expect(screen.queryByRole('button', { name: 'Recurring contribution' })).toBeNull();
  });

  it('opens an Entry over the Goal page on a row tap with no selection (story 28)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open(TRIP, entrySeed([deposit('d1', 25000)]));
    await user.click(await screen.findByText('Deposit d1'));
    expect(await screen.findByRole('dialog')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Trip', hidden: true })).toBeInTheDocument();
  });

  it('shows LoadError when the Goal read fails, and Retry loads it', async () => {
    const { start, control } = controlledStart([...ONBOARDED, goalStatement(testGoal(TRIP))]);
    control.failReads = /FROM goals WHERE id/;
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp({ path: '/plan/goals/g1', start });
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the goal.');
    control.failReads = null;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { name: 'Trip' })).toBeVisible();
  });
});
