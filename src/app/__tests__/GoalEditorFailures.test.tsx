import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { CivilDate, Goal } from '@/domain';
import { fireEvent, screen } from '@testing-library/react';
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

const PAST = 'Pick a target date that is not in the past';

function setup(path: string, ...goals: Partial<Goal>[]) {
  const c = controlledStart([...ONBOARDED, ...goals.map((o) => goalStatement(testGoal(o)))]);
  renderApp({ path, start: c.start });
  return { c, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const setDate = (value: string) => {
  fireEvent.change(screen.getByLabelText('Target date'), { target: { value } });
};

describe('Goal editor errors (stories 17, 19)', () => {
  it('shows the name and amount errors after leaving the fields and blocks Save', async () => {
    const { user } = setup('/plan/goals/new');
    await screen.findByRole('dialog', { name: 'New goal' });
    await user.click(screen.getByLabelText('Goal name'));
    await user.tab();
    expect(await screen.findByText('Enter a goal name')).toBeVisible();
    const amount = screen.getByLabelText('Target amount');
    await user.type(amount, '0');
    await user.tab();
    expect(await screen.findByText('Enter an amount above zero')).toBeVisible();
    expect(screen.getByRole('button', { name: /^Save$/ })).toBeDisabled();
  });

  it('says why 12,50 is refused, in place of "above zero"', async () => {
    const { user } = setup('/plan/goals/new');
    const amount = await screen.findByLabelText('Target amount');
    await user.type(amount, '12,50');
    expect(amount).toBeValid();
    await user.tab();
    expect(amount).toHaveAccessibleDescription(/Enter a number, or a sum like 12\.50\+3\.20/);
    expect(screen.queryByText('Enter an amount above zero')).toBeNull();
    expect(screen.getByRole('button', { name: /^Save$/ })).toBeDisabled();
  });

  it('shows no error before the person has been in the field', async () => {
    setup('/plan/goals/new');
    await screen.findByRole('dialog', { name: 'New goal' });
    expect(screen.queryByText('Enter a goal name')).toBeNull();
    expect(screen.queryByText('Enter an amount above zero')).toBeNull();
  });

  it('flags a past date typed on a new Goal and blocks Save', async () => {
    const { user } = setup('/plan/goals/new');
    await screen.findByRole('dialog', { name: 'New goal' });
    await user.type(screen.getByLabelText('Goal name'), 'Trip');
    await user.type(screen.getByLabelText('Target amount'), '500');
    setDate('2026-12-01');
    expect(await screen.findByText(PAST)).toBeVisible();
    expect(screen.getByRole('button', { name: /^Save$/ })).toBeDisabled();
    setDate('2026-12-20');
    expect(screen.queryByText(PAST)).toBeNull();
    expect(screen.getByRole('button', { name: /^Save$/ })).toBeEnabled();
  });

  it('accepts a stored past date until it is changed (story 19)', async () => {
    setup('/plan/goals/goal-1/edit', { targetDate: '2026-06-01' as CivilDate });
    await screen.findByRole('dialog', { name: 'Edit goal' });
    expect(await screen.findByLabelText('Target date')).toHaveValue('2026-06-01');
    expect(screen.queryByText(PAST)).toBeNull();
    setDate('2026-07-01');
    expect(await screen.findByText(PAST)).toBeVisible();
    setDate('2026-06-01');
    expect(screen.queryByText(PAST)).toBeNull();
  });
});

describe('Goal editor guards and failures (story 23)', () => {
  it('asks before discarding unsaved changes', async () => {
    const { user } = setup('/plan/goals/new');
    await screen.findByRole('dialog', { name: 'New goal' });
    await user.type(screen.getByLabelText('Goal name'), 'Trip');
    await user.click(screen.getByRole('button', { name: /^Cancel$/ }));
    expect(await screen.findByText('You have unsaved changes in this goal.')).toBeVisible();
  });

  it('closes without asking when nothing changed', async () => {
    const { user } = setup('/plan/goals/goal-1/edit', {});
    await screen.findByRole('dialog', { name: 'Edit goal' });
    await screen.findByDisplayValue('Holiday');
    await user.click(screen.getByRole('button', { name: /^Cancel$/ }));
    expect(screen.queryByText('You have unsaved changes in this goal.')).toBeNull();
  });

  it('says it could not open an unknown Goal, with Close', async () => {
    setup('/plan/goals/nope/edit');
    expect(await screen.findByText('Could not open the goal. Try again.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Close' })).toBeVisible();
  });

  it('shows the failure text when the save was not kept', async () => {
    const { c, user } = setup('/plan/goals/new');
    await screen.findByRole('dialog', { name: 'New goal' });
    await user.type(screen.getByLabelText('Goal name'), 'Fuel');
    await user.type(screen.getByLabelText('Target amount'), '90');
    c.stop();
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText("Couldn't save Fuel. Nothing was changed.")).toBeVisible();
    expect(screen.queryByText('Saved.')).toBeNull();
  });

  it.each([
    ['Archive', "Couldn't archive Holiday. Nothing was changed."],
    ['Delete', 'Could not delete "Holiday".'],
  ])('shows the failure text when "%s" was not kept', async (button, text) => {
    const { c, user } = setup('/plan/goals/goal-1/edit', {});
    await screen.findByRole('dialog', { name: 'Edit goal' });
    c.stop();
    await user.click(await screen.findByRole('button', { name: button }));
    expect(await screen.findByText(text)).toBeVisible();
  });

  it('shows the Restore failure text when the unarchive was not kept', async () => {
    const { c, user } = setup('/plan/goals/goal-1/edit', { isArchived: true });
    await screen.findByRole('dialog', { name: 'Edit goal' });
    c.stop();
    await user.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(await screen.findByText("Couldn't restore Holiday. Nothing was changed.")).toBeVisible();
  });

  it('blocks Archive, Delete and Cancel while a Save is in flight', async () => {
    const { c, user } = setup('/plan/goals/goal-1/edit', {});
    await screen.findByRole('dialog', { name: 'Edit goal' });
    await screen.findByDisplayValue('Holiday');
    await user.type(screen.getByLabelText('Goal name'), ' trip');
    const release = c.holdWrites();
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(screen.getByRole('button', { name: 'Archive' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Cancel$/ })).toBeDisabled();
    release();
    expect(await screen.findByText('Saved.')).toBeVisible();
  });
});
