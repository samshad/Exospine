/** Saving again what was already paid with a schedule makes no new bill; a new schedule still does (#700). */
import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, CivilDate, Entry, EntryId, GoalId } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  chooseSchedule,
  closed,
  editor,
  openSchedule,
  setDate,
  startClock,
  type User,
} from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const row = (over: Partial<Entry>) =>
  testEntry({
    id: 'p1' as EntryId,
    title: 'Rent',
    status: 'posted',
    occurredOn: day('2026-12-05'),
    ...over,
  });
const SUBSCRIPTION = {
  scheduleKind: 'subscription',
  repeatEvery: 1,
  repeatUnit: 'monthly',
} as const;
const savings = accountStatement(testAccount({ id: 'acct-sav' as AccountId, name: 'Savings' }));

async function save(user: User, dialog: HTMLElement, name: 'Edit entry' | 'New entry') {
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await closed(name);
}

async function rename(user: User, dialog: HTMLElement) {
  const title = await within(dialog).findByLabelText('Title (optional)');
  await user.clear(title);
  await user.type(title, 'Office rent');
}

it.each([
  { name: 'a waiting Upcoming changed to a Subscription', over: { scheduleKind: 'upcoming' } },
  { name: 'a waiting Subscription without a Series id', over: SUBSCRIPTION },
] as const)('$name gets its Series', async ({ over }) => {
  const waiting = row({
    ...over,
    status: 'scheduled',
    occurredOn: day('2027-01-05'),
    dueOn: day('2027-01-05'),
    seriesId: null,
  });
  const { user, rows } = openSchedule('/entries/p1', entrySeed([waiting]));
  const dialog = await editor('Edit entry');
  await chooseSchedule(user, dialog, 'Subscription');
  await rename(user, dialog);
  await save(user, dialog, 'Edit entry');
  expect(await rows()).toMatchObject([
    { id: 'p1', status: 'scheduled', schedule_kind: 'subscription', series_id: 'p1' },
  ]);
});

it('makes the next bill once when a paid Entry becomes a Subscription', async () => {
  const { user, rows, router } = openSchedule('/entries/p1', entrySeed([row({})]));
  const dialog = await editor('Edit entry');
  await chooseSchedule(user, dialog, 'Subscription');
  await save(user, dialog, 'Edit entry');
  const made = await rows();
  expect(made).toMatchObject([
    { id: 'p1', series_id: 'p1', next_occurrence_created: 1 },
    { status: 'scheduled', due_on: '2027-01-05', series_id: 'p1' },
  ]);
  await act(() => router.navigate('/entries/p1'));
  const again = await editor('Edit entry');
  await rename(user, again);
  await save(user, again, 'Edit entry');
  expect(await rows()).toHaveLength(2);
});

// A paid source copies as a plain Entry (Q6); a waiting one is in EntryDuplicateSchedule.test.tsx.
it('duplicates a paid Subscription without a Due date as a plain Entry, as before', async () => {
  const { user, rows } = openSchedule('/entries/p1', entrySeed([row(SUBSCRIPTION)]));
  const dialog = await editor('Edit entry');
  await user.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
  const fresh = await screen.findByRole('dialog', { name: 'New entry' });
  expect(within(fresh).getByRole('radio', { name: 'None' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await save(user, fresh, 'New entry');
  expect(await rows()).toMatchObject([
    { id: 'p1' },
    { status: 'posted', schedule_kind: null, series_id: null },
  ]);
});

it.each([
  {
    name: 'a paid repeating Transfer',
    seed: [
      savings,
      ...entrySeed(
        testTransfer('g1', 'default' as AccountId, 'acct-sav' as AccountId, {
          ...SUBSCRIPTION,
          title: 'Rent',
          status: 'posted',
          occurredOn: day('2026-12-05'),
        }),
      ),
    ],
    path: '/entries/g1-out',
  },
  {
    name: 'a paid repeating Goal contribution',
    seed: [
      goalStatement(testGoal({ id: 'g1' as GoalId })),
      ...entrySeed([row({ ...SUBSCRIPTION, direction: 'inflow', goalId: 'g1' })]),
    ],
    path: '/entries/p1',
  },
])('$name without a Due date or Series id saves a new title only', async ({ seed, path }) => {
  const { user, rows } = openSchedule(path, seed);
  const dialog = await editor('Edit entry');
  const before = await rows();
  await rename(user, dialog);
  await save(user, dialog, 'Edit entry');
  expect(await rows()).toEqual(before.map((one) => ({ ...one, title: 'Office rent' })));
});

it('changes the amount and date of a paid Subscription without a new bill', async () => {
  const { user, rows } = openSchedule('/entries/p1', entrySeed([row(SUBSCRIPTION)]));
  const dialog = await editor('Edit entry');
  const [before] = await rows();
  const amount = within(dialog).getByLabelText('Amount');
  await user.clear(amount);
  await user.type(amount, '45');
  setDate(dialog, '2026-12-01');
  await save(user, dialog, 'Edit entry');
  expect(await rows()).toEqual([{ ...before, amount: 4500, occurred_on: '2026-12-01' }]);
});

it('makes no next pair when a paid Subscription is switched to a Transfer', async () => {
  const seed = [savings, ...entrySeed([row(SUBSCRIPTION)])];
  const { user, rows } = openSchedule('/entries/p1', seed);
  const dialog = await editor('Edit entry');
  await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
  await user.click(await screen.findByRole('combobox', { name: 'To' }));
  await user.click(await screen.findByRole('option', { name: 'Savings · CAD' }));
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await closed('Edit entry');
  const saved = await rows();
  expect(saved).toHaveLength(2);
  for (const one of saved)
    expect(one).toMatchObject({
      status: 'posted',
      schedule_kind: 'subscription',
      due_on: null,
      series_id: null,
    });
});
