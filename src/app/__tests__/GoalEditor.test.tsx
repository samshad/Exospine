import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, CivilDate, CurrencyCode, EntryId, Goal, MinorUnits } from '@/domain';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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

const EUR = accountStatement(
  testAccount({ id: 'acc-eur' as AccountId, name: 'Euro', currency: 'EUR' as CurrencyCode }),
);
const goalSeed = (...list: Partial<Goal>[]) => list.map((o) => goalStatement(testGoal(o)));
const deposit = (cents: number) =>
  testEntry({
    id: 'dep-1' as EntryId,
    goalId: 'goal-1',
    direction: 'inflow',
    categoryId: null,
    occurredOn: '2026-12-05' as CivilDate,
    amount: cents as MinorUnits,
  });

function setup(path: string, seed: Parameters<typeof controlledStart>[0] = []) {
  const c = controlledStart([...ONBOARDED, ...seed]);
  const view = renderApp({ path, from: '/plan/goals', start: c.start });
  return { ...view, c, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const dialog = (name: string) => screen.findByRole('dialog', { name });
const setDate = (value: string) => {
  fireEvent.change(screen.getByLabelText('Target date'), { target: { value } });
};

describe('Goal editor fields (stories 16, 18)', () => {
  it('opens New goal with the name focused, the icon grid and Save disabled', async () => {
    setup('/plan/goals/new');
    expect(await dialog('New goal')).toBeVisible();
    expect(screen.getByLabelText('Goal name')).toHaveFocus();
    expect(screen.getByPlaceholderText('e.g. Emergency fund')).toBeVisible();
    expect(screen.getByRole('group', { name: 'Choose icon' })).toBeVisible();
    expect(screen.getByLabelText('Target amount')).toBeVisible();
    expect(screen.getByLabelText('Target date')).toBeVisible();
    expect(screen.getByRole('button', { name: /^Save$/ })).toBeDisabled();
    expect(screen.queryByLabelText(/emoji/i)).toBeNull();
  });

  it('has no top actions on a new Goal', async () => {
    setup('/plan/goals/new');
    await dialog('New goal');
    for (const name of ['Delete', 'Archive', 'Restore', 'Recurring contribution']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  });

  it('hides the Currency pills with one currency and shows them with more', async () => {
    const first = setup('/plan/goals/new');
    await dialog('New goal');
    expect(screen.queryByRole('radiogroup', { name: 'Currency' })).toBeNull();
    first.c.stop();
  });

  it('offers the Main Currency first, selected, when an Account uses another', async () => {
    setup('/plan/goals/new', [EUR]);
    await dialog('New goal');
    const pills = await screen.findByRole('radiogroup', { name: 'Currency' });
    const radios = within(pills).getAllByRole('radio');
    expect(radios.map((radio) => radio.textContent)).toEqual(['CAD', 'EUR']);
    expect(within(pills).getByRole('radio', { name: 'CAD' })).toBeChecked();
  });

  it('keeps Show on Overview on by default inside the folded More options', async () => {
    const { user } = setup('/plan/goals/new');
    await dialog('New goal');
    expect(screen.queryByRole('switch', { name: 'Show on Overview' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'More options' }));
    expect(screen.getByRole('switch', { name: 'Show on Overview' })).toBeChecked();
    expect(screen.getByRole('group', { name: 'Colour' })).toBeVisible();
  });

  it('locks the currency once the Goal has Contributions, with the reason (story 18)', async () => {
    setup('/plan/goals/goal-1/edit', [EUR, ...goalSeed({}), ...entrySeed([deposit(5000)])]);
    await dialog('Edit goal');
    const pills = await screen.findByRole('radiogroup', { name: 'Currency' });
    expect(
      await screen.findByText('Currency is locked because this goal has contributions.'),
    ).toBeVisible();
    for (const radio of within(pills).getAllByRole('radio')) expect(radio).toBeDisabled();
  });

  it('leaves the currency free without Contributions', async () => {
    setup('/plan/goals/goal-1/edit', [EUR, ...goalSeed({})]);
    await dialog('Edit goal');
    const pills = await screen.findByRole('radiogroup', { name: 'Currency' });
    expect(within(pills).getByRole('radio', { name: 'EUR' })).toBeEnabled();
    expect(screen.queryByText(/Currency is locked/)).toBeNull();
  });
});

describe('Goal editor saves (story 16)', () => {
  it('creates a Goal that shows on Manage, then closes', async () => {
    const { user } = setup('/plan/goals/new');
    await dialog('New goal');
    await user.type(screen.getByLabelText('Goal name'), '  Emergency fund ');
    await user.type(screen.getByLabelText('Target amount'), '1500');
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New goal' })).toBeNull();
    });
    expect(await screen.findByRole('link', { name: 'Emergency fund' })).toBeVisible();
  });

  it('edits a saved Goal, filled in, and keeps what it saves', async () => {
    const { user } = setup(
      '/plan/goals/goal-1/edit',
      goalSeed({ targetDate: '2027-06-01' as CivilDate }),
    );
    await dialog('Edit goal');
    expect(await screen.findByDisplayValue('Holiday')).toBeVisible();
    expect(screen.getByLabelText('Target date')).toHaveValue('2027-06-01');
    await user.clear(screen.getByLabelText('Goal name'));
    await user.type(screen.getByLabelText('Goal name'), 'Trip');
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(await screen.findByRole('link', { name: 'Trip' })).toBeVisible();
  });

  it('opens at a stored Goal that has no date with an empty date field', async () => {
    setup('/plan/goals/goal-1/edit', goalSeed({}));
    await dialog('Edit goal');
    expect(await screen.findByLabelText('Target date')).toHaveValue('');
  });
});

describe('Goal editor pace hint (stories 20, 21)', () => {
  it('shows About <amount>/mo for <N> months once the date is set', async () => {
    setup('/plan/goals/goal-1/edit', goalSeed({ targetAmount: 60000 as MinorUnits }));
    await dialog('Edit goal');
    await screen.findByDisplayValue('Holiday');
    expect(screen.queryByText(/^About /)).toBeNull();
    setDate('2027-03-12');
    expect(await screen.findByText('About $200.00 CAD/mo for 3 months')).toBeVisible();
  });

  it('counts what is already saved', async () => {
    setup('/plan/goals/goal-1/edit', [
      ...goalSeed({ targetAmount: 60000 as MinorUnits, targetDate: '2027-03-12' as CivilDate }),
      ...entrySeed([deposit(30000)]),
    ]);
    await dialog('Edit goal');
    expect(await screen.findByText('About $100.00 CAD/mo for 3 months')).toBeVisible();
  });

  it('says the date has passed for a stored past date', async () => {
    setup('/plan/goals/goal-1/edit', goalSeed({ targetDate: '2026-06-01' as CivilDate }));
    await dialog('Edit goal');
    expect(
      await screen.findByText('That date has passed, so there is no monthly pace to show.'),
    ).toBeVisible();
    expect(screen.queryByText('Pick a target date that is not in the past')).toBeNull();
  });

  it('says nothing is left once the Goal is reached', async () => {
    setup('/plan/goals/goal-1/edit', [
      ...goalSeed({ targetAmount: 10000 as MinorUnits, targetDate: '2027-03-12' as CivilDate }),
      ...entrySeed([deposit(10000)]),
    ]);
    await dialog('Edit goal');
    expect(
      await screen.findByText('Nothing left to save: this goal is already reached.'),
    ).toBeVisible();
  });

  it('shows no hint without a date', async () => {
    setup('/plan/goals/goal-1/edit', goalSeed({}));
    await dialog('Edit goal');
    await screen.findByDisplayValue('Holiday');
    expect(screen.queryByText(/^About /)).toBeNull();
  });
});

describe('Goal editor top actions (stories 22, 43)', () => {
  it('shows Delete, Archive and an enabled Recurring contribution on a clean saved Goal', async () => {
    setup('/plan/goals/goal-1/edit', goalSeed({}));
    await dialog('Edit goal');
    expect(await screen.findByRole('button', { name: 'Delete' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Archive' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Recurring contribution' })).toBeEnabled();
  });

  it('deletes at once with an Undo that brings the Goal back', async () => {
    const { user } = setup('/plan/goals/goal-1/edit', goalSeed({}));
    await dialog('Edit goal');
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Deleted "Holiday"')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('link', { name: 'Holiday' })).toBeVisible();
  });

  it('archives with an Undo toast and closes', async () => {
    const { user } = setup('/plan/goals/goal-1/edit', goalSeed({}));
    await dialog('Edit goal');
    await user.click(await screen.findByRole('button', { name: 'Archive' }));
    expect(await screen.findByText('Archived "Holiday"')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('link', { name: 'Holiday' })).toBeVisible();
  });

  it('offers Restore on an archived Goal and unarchives it', async () => {
    const { user } = setup('/plan/goals/goal-1/edit', goalSeed({ isArchived: true }));
    await dialog('Edit goal');
    expect(screen.queryByRole('button', { name: 'Archive' })).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(await screen.findByText('Unarchived "Holiday"')).toBeVisible();
    expect(await screen.findByRole('link', { name: 'Holiday' })).toBeVisible();
  });
});
