import { entrySeed, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { CivilDate, EntryId, Goal, GoalId, MinorUnits } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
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

const gid = (text: string) => text as GoalId;
const HOLIDAY = { id: gid('g-trip'), name: 'Holiday', sortOrder: 1 };
const CAR = { id: gid('g-car'), name: 'Car', sortOrder: 2 };
const OLD = { id: gid('g-old'), name: 'Old trip', isArchived: true, sortOrder: 3 };
const goalSeed = (list: Partial<Goal>[]) => list.map((o) => goalStatement(testGoal(o)));
const deposit = (goal: string, cents: number) =>
  testEntry({
    id: `d-${goal}` as EntryId,
    goalId: goal,
    direction: 'inflow',
    categoryId: null,
    occurredOn: '2026-12-05' as CivilDate,
    amount: cents as MinorUnits,
  });

function open(list: Partial<Goal>[], extra: ReturnType<typeof entrySeed> = [], from?: string) {
  const c = controlledStart([...ONBOARDED, ...goalSeed(list), ...extra]);
  const view = renderApp({
    path: '/plan/goals',
    ...(from === undefined ? {} : { from }),
    start: c.start,
  });
  return { ...view, c, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

function rowOf(name: string): HTMLElement {
  const row = screen.getByRole('link', { name }).closest('li');
  if (row === null) throw new Error(`no row for ${name}`);
  return row;
}

const openArchived = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'Archived goals' }));
};

describe('Manage goals (stories 11, 12, 15)', () => {
  it('shows the header, search and sections, with the Goals | Loans switch (story 11, B4)', async () => {
    open([HOLIDAY, OLD]);
    expect(await screen.findByRole('heading', { name: 'Manage goals & loans' })).toBeVisible();
    expect(within(screen.getByRole('main')).getByText('Plan')).toBeVisible();
    expect(
      screen.getByText('Search, reorder, archive, or remove your goals and loans.'),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'New goal' })).toHaveAttribute(
      'href',
      '/plan/goals/new',
    );
    expect(screen.getByRole('textbox', { name: 'Search goals...' })).toBeVisible();
    expect(screen.getByText('Active goals')).toBeVisible();
    expect(screen.getByText('Drag to reorder')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Archived goals' })).toBeVisible();
    expect(screen.getByRole('radiogroup', { name: 'Manage list' })).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Goals' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Loans' })).not.toBeChecked();
  });

  it('shows "<N>% of <target>" and "Completed", and opens the editor from the name (story 12)', async () => {
    open([HOLIDAY, CAR], entrySeed([deposit('g-trip', 25000), deposit('g-car', 100000)]));
    await screen.findByRole('link', { name: 'Holiday' });
    expect(await within(rowOf('Holiday')).findByText(/25%/)).toHaveTextContent(
      '25% of $1,000.00 CAD',
    );
    expect(await within(rowOf('Car')).findByText('Completed')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Holiday' })).toHaveAttribute(
      'href',
      '/plan/goals/g-trip/edit',
    );
    expect(within(rowOf('Holiday')).getByRole('button', { name: 'Reorder Holiday' })).toBeVisible();
  });

  it('lists archived rows with Unarchive and Delete under a collapsed heading', async () => {
    const { user } = open([HOLIDAY, OLD]);
    const heading = await screen.findByRole('button', { name: 'Archived goals' });
    expect(screen.queryByText('Old trip')).toBeNull();
    await user.click(heading);
    const row = rowOf('Old trip');
    expect(within(row).getByRole('button', { name: 'Unarchive' })).toBeVisible();
    expect(within(row).getByRole('button', { name: 'Delete goal' })).toBeVisible();
    expect(within(row).queryByRole('button', { name: 'Archive goal' })).toBeNull();
  });

  it('shows the empty state with a New goal link when there are no Goals', async () => {
    open([]);
    expect(await screen.findByText('No goals yet')).toBeVisible();
    expect(screen.getAllByRole('link', { name: 'New goal' })).toHaveLength(2);
    expect(screen.queryByText('Active goals')).toBeNull();
  });

  it('shows "Could not load your goals." with Retry when the read fails', async () => {
    open([{ id: gid('x') }], [{ sql: 'DROP TABLE goals', params: [] }]);
    expect(await screen.findByText('Could not load your goals.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
  });

  it('filters by name, says when nothing matches and clears the search (story 15)', async () => {
    const { user } = open([HOLIDAY, CAR, OLD]);
    await screen.findByRole('link', { name: 'Holiday' });
    const box = screen.getByRole('textbox', { name: 'Search goals...' });
    await user.type(box, 'CA');
    expect(screen.queryByRole('link', { name: 'Holiday' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Car' })).toBeVisible();
    await user.clear(box);
    await user.type(box, 'zzz');
    expect(await screen.findByText('No goals match "zzz"')).toBeVisible();
    expect(screen.getByText('Try a different search term or clear the filter.')).toBeVisible();
    expect(screen.queryByText('Active goals')).toBeNull();
    await user.click(screen.getByText('Clear search'));
    expect(box).toHaveValue('');
    expect(await screen.findByRole('link', { name: 'Holiday' })).toBeVisible();
  });

  it('device Back clears the search first, then leaves the page', async () => {
    const { user, router } = open([HOLIDAY, CAR], [], '/plan');
    await screen.findByRole('link', { name: 'Holiday' });
    const box = screen.getByRole('textbox', { name: 'Search goals...' });
    await user.type(box, 'ca');
    await act(() => router.navigate(-1));
    await waitFor(() => {
      expect(box).toHaveValue('');
    });
    expect(router.state.location.pathname).toBe('/plan/goals');
    await act(() => router.navigate(-1));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/plan');
    });
  });
});

describe('Manage goals row actions (stories 14, 43)', () => {
  it('archives at once with an Undo that brings it back', async () => {
    const { user } = open([HOLIDAY, CAR]);
    await screen.findByRole('link', { name: 'Holiday' });
    await user.click(within(rowOf('Holiday')).getByRole('button', { name: 'Archive goal' }));
    expect(await screen.findByText('Archived "Holiday"')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Holiday' })).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('link', { name: 'Holiday' })).toBeVisible();
  });

  it.each([
    ['two quick clicks', '[MouseLeft][MouseLeft]'],
    ['Enter twice', '{Enter}{Enter}'],
    ['a held Enter', '{Enter>5/}'],
  ])('archives once on %s', async (_, press) => {
    const { c, user } = open([HOLIDAY, CAR]);
    await screen.findByRole('link', { name: 'Holiday' });
    const button = within(rowOf('Holiday')).getByRole('button', { name: 'Archive goal' });
    let writes = 0;
    Object.defineProperty(c.control, 'holdWrites', {
      get: () => {
        writes += 1;
        return null;
      },
    });
    if (press.startsWith('[')) await user.pointer({ target: button, keys: press });
    else {
      button.focus();
      await user.keyboard(press);
    }
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Holiday' })).toBeNull();
    });
    expect(writes).toBe(1);
  });

  it('unarchives with a plain toast', async () => {
    const { user } = open([HOLIDAY, OLD]);
    await openArchived(user);
    await user.click(within(rowOf('Old trip')).getByRole('button', { name: 'Unarchive' }));
    expect(await screen.findByText('Unarchived "Old trip"')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Archived goals' })).toBeNull();
    });
    expect(await screen.findByRole('link', { name: 'Old trip' })).toBeVisible();
  });

  it('deletes at once, with no dialog, and Undo brings the Goal back', async () => {
    const { user } = open([HOLIDAY, CAR]);
    await screen.findByRole('link', { name: 'Holiday' });
    await user.click(within(rowOf('Holiday')).getByRole('button', { name: 'Delete goal' }));
    expect(await screen.findByText('Deleted "Holiday"')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Holiday' })).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('link', { name: 'Holiday' })).toBeVisible();
  });

  it('deletes an archived Goal from its row too', async () => {
    const { user } = open([HOLIDAY, OLD]);
    await openArchived(user);
    await user.click(within(rowOf('Old trip')).getByRole('button', { name: 'Delete goal' }));
    expect(await screen.findByText('Deleted "Old trip"')).toBeVisible();
  });

  it.each([
    ['Archive goal', 'Holiday', "Couldn't archive Holiday. Nothing was changed."],
    ['Delete goal', 'Holiday', 'Could not delete "Holiday".'],
  ])('shows the failure text when "%s" was not kept', async (button, name, text) => {
    const { c, user } = open([HOLIDAY, CAR]);
    await screen.findByRole('link', { name });
    c.stop();
    await user.click(within(rowOf(name)).getByRole('button', { name: button }));
    expect(await screen.findByText(text)).toBeVisible();
    expect(screen.getByRole('link', { name })).toBeVisible();
  });

  it.each([
    ['Archive goal', "Couldn't undo. Holiday stays archived."],
    ['Delete goal', "Couldn't undo. The goal is in Recently Deleted."],
  ])('says the Undo failed when Undo after "%s" was not kept', async (button, text) => {
    const { c, user } = open([HOLIDAY, CAR]);
    await screen.findByRole('link', { name: 'Holiday' });
    await user.click(within(rowOf('Holiday')).getByRole('button', { name: button }));
    await screen.findByRole('button', { name: 'Undo' });
    c.stop();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText(text)).toBeVisible();
  });

  it('shows the failure text when the unarchive was not kept', async () => {
    const { c, user } = open([HOLIDAY, OLD]);
    await openArchived(user);
    c.stop();
    await user.click(within(rowOf('Old trip')).getByRole('button', { name: 'Unarchive' }));
    expect(
      await screen.findByText("Couldn't restore Old trip. Nothing was changed."),
    ).toBeVisible();
  });
});
