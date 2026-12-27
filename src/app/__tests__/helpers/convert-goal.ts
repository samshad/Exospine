/** A Savings Goal holding 5,000.00, one Entry tied to it, and the switch to a Transfer (#704). */
import {
  accountStatement,
  categorySeed,
  entrySeed,
  testAccount,
  testCategory,
  testEntry,
} from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  type Entry,
  type EntryId,
  type GoalId,
  goalSaved,
  type MinorUnits,
} from '@/domain';
import { screen, within } from '@testing-library/react';

import { closed, editor, openSchedule } from './schedule-app';

export const ADD = 'Add to goal';
export const TAKE = 'Take out of goal';

const GOAL = testGoal({ id: 'g1' as GoalId, name: 'Trip', targetAmount: 1000000 as MinorUnits });
const account = (id: string, name: string) =>
  accountStatement(testAccount({ id: id as AccountId, name }));

export const tied = (id: string, over: Partial<Entry>) =>
  testEntry({
    id: id as EntryId,
    accountId: 'sav' as AccountId,
    categoryId: null,
    goalId: 'g1',
    occurredOn: '2026-12-01' as CivilDate,
    ...over,
  });

export type GoalApp = ReturnType<typeof open>;

/** Renders `path` over the Goal, the 5,000.00 that fills it, and `entries`. */
export function open(path: string, ...entries: Entry[]) {
  return openSchedule(path, [
    ...categorySeed([
      testCategory({ id: 'cat-food' as CategoryId, name: 'Food', kind: 'expense' }),
      testCategory({ id: 'cat-pay' as CategoryId, name: 'Side income', kind: 'income' }),
    ]),
    account('sav', 'Savings'),
    account('chq', 'Chequing'),
    goalStatement(GOAL),
    goalStatement(testGoal({ id: 'g2' as GoalId, name: 'Car' })),
    ...entrySeed([
      tied('before', { direction: 'inflow', amount: 500000 as MinorUnits }),
      ...entries,
    ]),
  ]);
}

export async function savedInGoal(app: GoalApp) {
  const rows = await app.query(
    'SELECT goal_id, goal_takes_out, kind, status, direction, currency, amount FROM entries',
  );
  return goalSaved(
    GOAL,
    rows.map((row) => ({
      goalId: row.goal_id as Entry['goalId'],
      goalTakesOut: row.goal_takes_out === 1,
      kind: row.kind as Entry['kind'],
      status: row.status as Entry['status'],
      direction: row.direction as Entry['direction'],
      currency: row.currency as Entry['currency'],
      amount: row.amount as Entry['amount'],
    })),
  );
}

/** Both halves' Goal link, From (out) last. */
export const halves = (app: GoalApp) =>
  app.query(
    "SELECT direction, goal_id, goal_takes_out FROM entries WHERE kind = 'transfer' ORDER BY direction",
  );

export const both = (goalId: string | null, takesOut: number) =>
  ['inflow', 'outflow'].map((direction) => ({
    direction,
    goal_id: goalId,
    goal_takes_out: takesOut,
  }));

/** On the open editor: the Transfer tab, then the other Account in `field`. */
export async function turn({ user }: GoalApp, field: 'From' | 'To') {
  const dialog = await editor('Edit entry');
  await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
  await user.click(await screen.findByRole('combobox', { name: field }));
  await user.click(await screen.findByRole('option', { name: 'Chequing · CAD' }));
  // The switch draws the form again.
  return editor('Edit entry');
}

export async function pickGoal({ user }: GoalApp, dialog: HTMLElement, name: string) {
  await user.click(within(dialog).getByRole('combobox', { name: 'Goal' }));
  await user.click(await screen.findByRole('option', { name }));
}

export async function save({ user }: GoalApp, name: 'New entry' | 'Edit entry' = 'Edit entry') {
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await closed(name);
}
