import { entrySeed, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type {
  CategoryId,
  CivilDate,
  CurrencyCode,
  EntryId,
  Goal,
  GoalId,
  MinorUnits,
} from '@/domain';
import { HOME_BOOK_ID } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z')); // Dec 12, 11:00 in Halifax
});
afterEach(() => {
  vi.useRealTimers();
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

const gid = (text: string) => text as GoalId;
const HOLIDAY = { id: gid('g-trip'), name: 'Holiday' };
const SAVED_PREF = {
  sql: "INSERT INTO device_preferences (key, value) VALUES ('goalTotalDisplay', 'saved')",
  params: [],
};

const goalSeed = (list: Partial<Goal>[]) => list.map((o) => goalStatement(testGoal(o)));
const deposit = (id: string, goal: string, cents: number, on = '2026-12-05') =>
  testEntry({
    id: id as EntryId,
    goalId: goal,
    direction: 'inflow',
    categoryId: null,
    occurredOn: on as CivilDate,
    amount: cents as MinorUnits,
  });

function open(seed: ReturnType<typeof goalSeed>, extra: ReturnType<typeof entrySeed> = []) {
  return renderApp({ path: '/plan', seed: [...ONBOARDED, ...seed, ...extra] });
}

async function cardNamed(name: RegExp | string): Promise<HTMLElement> {
  const link = await screen.findByRole('link', { name });
  const card = link.closest('li');
  if (card === null) throw new Error('link is not in a card');
  return card;
}

describe('Plan Goals section (stories 1 to 3, 8 to 10)', () => {
  it('lists the open Goals in their saved order, with archived Goals out (stories 1, 9)', async () => {
    open(
      goalSeed([
        { ...HOLIDAY, isPinned: false, sortOrder: 0 },
        { id: gid('g-car'), name: 'Car', isPinned: true, sortOrder: 5 },
        { id: gid('g-old'), name: 'Old', isArchived: true },
      ]),
    );
    await screen.findByRole('link', { name: /Holiday/ });
    const region = screen.getByRole('region', { name: 'Goals' });
    const names = within(region)
      .getAllByRole('link', { name: /Holiday|Car|Old/ })
      .map((link) => link.getAttribute('href'));
    expect(names).toEqual(['/plan/goals/g-trip', '/plan/goals/g-car']);
    expect(screen.queryByText('Old')).not.toBeInTheDocument();
  });

  it('shows the same Goals under any Book scope (story 2)', async () => {
    useBookScopeStore.setState({ scope: { kind: 'one', bookId: HOME_BOOK_ID } });
    open(goalSeed([HOLIDAY]));
    expect(await screen.findByRole('link', { name: /Holiday/ })).toBeVisible();
  });

  it('draws a card with its meter, the Remaining amount line and a link to the Goal page (story 3)', async () => {
    open(goalSeed([HOLIDAY]), entrySeed([deposit('d1', 'g-trip', 25000)]));
    const card = await cardNamed(/Holiday/);
    expect(await within(card).findByRole('progressbar', { name: 'Holiday' })).toBeVisible();
    expect(within(card).getByRole('link')).toHaveAttribute('href', '/plan/goals/g-trip');
    expect(card).toHaveTextContent('$750.00 CAD left of $1,000.00 CAD');
  });

  it('shows the Saved amount line when the shared preference says so (story 3)', async () => {
    renderApp({
      path: '/plan',
      seed: [
        ...ONBOARDED,
        ...goalSeed([HOLIDAY]),
        ...entrySeed([deposit('d1', 'g-trip', 25000)]),
        SAVED_PREF,
      ],
    });
    expect(await screen.findByText(/saved of/)).toHaveTextContent(
      '$250.00 CAD saved of $1,000.00 CAD',
    );
  });

  it('shows the deadline status and the pace hint under the meter', async () => {
    open(
      goalSeed([{ ...HOLIDAY, targetDate: '2026-12-22' as CivilDate }]),
      entrySeed([deposit('d1', 'g-trip', 25000)]),
    );
    const card = await cardNamed(/Holiday/);
    expect(await within(card).findByText('10 days left')).toBeVisible();
    expect(within(card).getByText('About $750.00 CAD/mo for 1 month')).toBeVisible();
  });

  it('shows "Goal reached" instead of a deadline once Saved meets the Target', async () => {
    open(
      goalSeed([{ ...HOLIDAY, targetDate: '2026-12-22' as CivilDate }]),
      entrySeed([deposit('d1', 'g-trip', 100000)]),
    );
    const card = await cardNamed(/Holiday/);
    expect(await within(card).findByText('Goal reached')).toBeVisible();
    expect(within(card).queryByText(/days left/)).not.toBeInTheDocument();
    expect(within(card).queryByText(/About/)).not.toBeInTheDocument();
  });

  it('opens Manage from "Edit goals & loans" (story 8)', async () => {
    open(goalSeed([HOLIDAY]));
    await screen.findByRole('link', { name: /Holiday/ });
    expect(
      within(screen.getByRole('region', { name: 'Goals' })).getByRole('link', {
        name: 'Edit goals & loans',
      }),
    ).toHaveAttribute('href', '/plan/goals');
  });

  it('shows the empty state with "New goal" when there are no Goals (story 10)', async () => {
    open([]);
    expect(await screen.findByText('No goals yet')).toBeVisible();
    expect(screen.getByRole('link', { name: 'New goal' })).toHaveAttribute(
      'href',
      '/plan/goals/new',
    );
    expect(
      within(screen.getByRole('region', { name: 'Goals' })).getByRole('link', {
        name: 'Edit goals & loans',
      }),
    ).toBeVisible();
  });

  it('shows "Could not load your goals." with Retry when the read fails', async () => {
    open([{ sql: 'DROP TABLE goals', params: [] }]);
    expect(await screen.findByText('Could not load your goals.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
    expect(
      within(screen.getByRole('region', { name: 'Goals' })).queryByRole('link', {
        name: 'Edit goals & loans',
      }),
    ).not.toBeInTheDocument();
  });
});

/** The editor a chip opened, once the chips have read the last Contribution. */
async function tap(card: HTMLElement, label: string) {
  const chip = within(card).getByRole('button', { name: label });
  await waitFor(() => {
    expect(chip).toBeEnabled();
  });
  await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(chip);
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await within(dialog).findByLabelText('Amount');
  return dialog;
}

describe('Plan Goals quick deposits (stories 4 to 7)', () => {
  it('shows +10, +50, +100 and Custom outside the card link', async () => {
    open(goalSeed([HOLIDAY]));
    const card = await cardNamed(/Holiday/);
    const chips = within(card).getAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual(['+10', '+50', '+100', 'Custom']);
    for (const chip of chips) expect(chip.closest('a')).toBeNull();
  });

  it("names each card's chips by its Goal, so two cards' +10 are told apart", async () => {
    open(goalSeed([HOLIDAY, { id: gid('g-car'), name: 'Car' }]));
    await cardNamed(/Holiday/);
    const car = screen.getByRole('group', { name: 'Car' });
    const holiday = screen.getByRole('group', { name: 'Holiday' });
    expect(within(car).getByRole('button', { name: '+10' })).not.toBe(
      within(holiday).getByRole('button', { name: '+10' }),
    );
  });

  it('opens a Transfer with the amount and the Goal when there is no Contribution yet (story 6)', async () => {
    open(goalSeed([HOLIDAY]));
    const dialog = await tap(await cardNamed(/Holiday/), '+10');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('10.00');
    expect(within(dialog).getByRole('combobox', { name: 'From' })).not.toHaveTextContent(/Cash/);
    expect(await within(dialog).findByRole('combobox', { name: 'Goal' })).toHaveTextContent(
      'Holiday',
    );
  });

  it("opens an Income Entry on the last Contribution's Account and Category (story 5)", async () => {
    open(
      goalSeed([HOLIDAY]),
      entrySeed([{ ...deposit('d1', 'g-trip', 25000), categoryId: 'cat-salary' as CategoryId }]),
    );
    const dialog = await tap(await cardNamed(/Holiday/), '+50');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('50.00');
    expect(within(dialog).getByRole('combobox', { name: 'Account' })).toHaveTextContent('Cash');
    expect(within(dialog).getByRole('tab', { name: 'Income', selected: true })).toBeVisible();
    expect(await within(dialog).findByRole('combobox', { name: 'Goal' })).toHaveTextContent(
      'Holiday',
    );
  });

  it('opens the editor with no amount for Custom (story 7)', async () => {
    open(goalSeed([HOLIDAY]), entrySeed([deposit('d1', 'g-trip', 25000)]));
    const dialog = await tap(await cardNamed(/Holiday/), 'Custom');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    expect(within(dialog).getByRole('combobox', { name: 'Account' })).toHaveTextContent('Cash');
  });

  it('counts chips in the Goal currency exponent (story 4)', async () => {
    open(goalSeed([{ ...HOLIDAY, currency: 'JPY' as CurrencyCode }]));
    const dialog = await tap(await cardNamed(/Holiday/), '+100');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('100');
  });
});
