/** #700: a Series that ended stays ended when its last paid Entry becomes a Transfer. */
import {
  accountStatement,
  categorySeed,
  entrySeed,
  testAccount,
  testCategory,
  testEntry,
} from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type {
  AccountId,
  CategoryId,
  CivilDate,
  Entry,
  EntryId,
  GoalId,
  MinorUnits,
} from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  chooseSchedule,
  closed,
  editor,
  openSchedule,
  setDate,
  startClock,
} from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const account = (id: string, name: string) =>
  accountStatement(testAccount({ id: id as AccountId, name }));
const deposit = (id: string, on: string, over: Partial<Entry> = {}) =>
  testEntry({
    id: id as EntryId,
    title: 'Trip money',
    accountId: 'sav' as AccountId,
    direction: 'inflow',
    categoryId: 'cat-pay' as CategoryId,
    occurredOn: day(on),
    amount: 10000 as MinorUnits,
    ...over,
  });
const monthly = (on: string): Partial<Entry> => ({
  scheduleKind: 'repeating',
  repeatEvery: 1,
  repeatUnit: 'monthly',
  seriesId: 's',
  seriesDay: 10,
  seriesOn: day(on),
  dueOn: day(on),
});

type App = ReturnType<typeof open>;

function open(path: string, ...entries: Entry[]) {
  return openSchedule(path, [
    ...categorySeed([
      testCategory({ id: 'cat-pay' as CategoryId, name: 'Side income', kind: 'income' }),
    ]),
    account('sav', 'Savings'),
    account('chq', 'Chequing'),
    goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' })),
    ...entrySeed(entries),
  ]);
}

/** Opens a paid income, and turns it into a Transfer from Chequing. */
async function toTransfer({ router, user }: App, id: string) {
  await act(() => router.navigate(`/entries/${id}`));
  const dialog = await editor('Edit entry');
  await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
  await user.click(await screen.findByRole('combobox', { name: 'From' }));
  await user.click(await screen.findByRole('option', { name: 'Chequing · CAD' }));
  // The switch draws the form again.
  return editor('Edit entry');
}

async function save({ user }: App) {
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await closed('Edit entry');
}

/** Status and date of each row, but the one that filled the Goal before. */
const stored = async (app: App) =>
  (await app.rows())
    .filter((row) => row.id !== 'before')
    .map((row) => `${String(row.status)} ${String(row.occurred_on)}`)
    .sort();

it('starts no new payment after the one that reached the Goal', async () => {
  const app = open(
    '/entries/pay',
    deposit('before', '2026-12-01', { goalId: 'g1', amount: 90000 as MinorUnits }),
    deposit('pay', '2026-12-10', { ...monthly('2026-12-10'), goalId: 'g1', status: 'scheduled' }),
  );
  const dialog = await editor('Edit entry');
  await app.user.click(within(dialog).getByRole('button', { name: /^(Receive|Mark received)$/ }));
  await closed('Edit entry');
  // The Goal is reached, so the Series ended: no next one waits.
  const paid = await stored(app);
  expect(paid).toEqual([expect.stringMatching(/^posted /)]);

  await toTransfer(app, 'pay');
  await save(app);
  expect(await stored(app)).toEqual([...paid, ...paid]);
});

const PAID_AND_NEXT = [
  deposit('pay', '2026-12-10', { ...monthly('2026-12-10'), nextOccurrenceCreated: true }),
  deposit('next', '2027-01-10', { ...monthly('2027-01-10'), status: 'scheduled' }),
];

it('makes no new payment for the one that the person deleted', async () => {
  const app = open('/entries/next', ...PAID_AND_NEXT);
  const dialog = await editor('Edit entry');
  await app.user.click(within(dialog).getByRole('button', { name: 'Delete' }));
  await closed('Edit entry');
  expect(await stored(app)).toEqual(['posted 2026-12-10']);

  await toTransfer(app, 'pay');
  await save(app);
  expect(await stored(app)).toEqual(['posted 2026-12-10', 'posted 2026-12-10']);
});

it('makes no new payment when the person took the Repeat off the next one', async () => {
  const app = open('/entries/next', ...PAID_AND_NEXT);
  await chooseSchedule(app.user, await editor('Edit entry'), 'Upcoming');
  await save(app);

  await toTransfer(app, 'pay');
  await save(app);
  expect(await stored(app)).toEqual([
    'posted 2026-12-10',
    'posted 2026-12-10',
    'scheduled 2027-01-10',
  ]);
});

it('makes the first next one when a one-time Entry gets its Repeat in the same switch', async () => {
  const app = open('/entries', deposit('pay', '2026-12-10'));
  await chooseSchedule(app.user, await toTransfer(app, 'pay'), 'Repeating');
  await save(app);
  expect(await stored(app)).toEqual([
    'posted 2026-12-10',
    'posted 2026-12-10',
    'scheduled 2027-01-10',
    'scheduled 2027-01-10',
  ]);
});

it('waits when a one-time Entry gets a Repeat and a later date in the same switch', async () => {
  const app = open('/entries', deposit('pay', '2026-12-10'));
  const dialog = await toTransfer(app, 'pay');
  await chooseSchedule(app.user, dialog, 'Repeating');
  setDate(dialog, '2026-12-25');
  await save(app);
  expect(await stored(app)).toEqual(['scheduled 2026-12-25', 'scheduled 2026-12-25']);
});
