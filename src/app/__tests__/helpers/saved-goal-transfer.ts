/** A Transfer saved before, opened again in the real editor, with what both halves and Saved hold (#704). */
import { entrySeed, testEntry, testTransfer } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { Statement } from '@/db';
import { goalSavedTotals } from '@/db/repositories/goals-repository';
import type { AccountId, CurrencyCode, Entry, EntryId, Goal, GoalId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';

import { seed, start } from './goal-currency-app';

export const CAD = 'CAD' as CurrencyCode;
export const ADD_CHOICE = 'Add to goal';
export const TAKE_CHOICE = 'Take out of goal';
export const HOLIDAY = 'goal-1' as GoalId;
export const CAR = 'goal-2' as GoalId;

const SQL = `SELECT direction, goal_id, goal_takes_out FROM entries
  WHERE kind = 'transfer' ORDER BY transfer_group, direction`;

/** What both halves of one Transfer hold, the inflow first. */
export const halves = (goalId: string | null, takesOut: number) =>
  ['inflow', 'outflow'].map((direction) => ({
    direction,
    goal_id: goalId,
    goal_takes_out: takesOut,
  }));

/** 100.00 already in Holiday and 50.00 in Car, so a take-out shows. */
const already = (id: string, goalId: GoalId, amount: number) =>
  testEntry({
    id: id as EntryId,
    accountId: 'cad2' as AccountId,
    direction: 'inflow',
    amount: amount as MinorUnits,
    goalId,
  });

/** 12.50 from "Wallet" to "Savings", under the ids `t-out` and `t-in`. */
export const savedTransfer = (shared: Partial<Entry> = {}): [Entry, Entry] =>
  testTransfer('t', 'cad1' as AccountId, 'cad2' as AccountId, {
    amount: 1250 as MinorUnits,
    title: 'Float',
    ...shared,
  });

export const SAVED_HOLIDAY = 10000;
export const SAVED_CAR = 5000;

export async function openSaved(
  entries: readonly Entry[],
  holiday: Partial<Goal> = { currency: CAD },
  extra: readonly Statement[] = [],
) {
  const app = await start([
    ...seed(holiday),
    goalStatement(testGoal({ id: CAR, name: 'Car', sortOrder: 1 })),
    ...entrySeed([
      already('a-holiday', HOLIDAY, SAVED_HOLIDAY),
      already('a-car', CAR, SAVED_CAR),
      ...entries,
    ]),
    ...extra,
  ]);
  const found = () => screen.getByRole('dialog', { name: 'Edit entry' });
  const open = async () => {
    await app.go('/entries/t-in');
    await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(found()).findByLabelText('Amount');
    await app.settle();
    return found();
  };
  const goalPicker = () => within(found()).getByRole('combobox', { name: 'Goal' });
  const choice = (name: string) => within(found()).getByRole('radio', { name });
  return {
    ...app,
    open,
    goalPicker,
    choice,
    goal: async (name: string) => {
      await app.user.click(goalPicker());
      await app.user.click(await screen.findByRole('option', { name }));
      await app.settle();
    },
    choose: async (name: string) => {
      await app.user.click(choice(name));
      await app.settle();
    },
    title: async (text: string) => {
      const field = within(found()).getByLabelText('Title (optional)');
      await app.user.clear(field);
      await app.user.type(field, text);
    },
    press: async (name: string) => {
      await app.user.click(within(found()).getByRole('button', { name }));
      await app.settle();
    },
    rows: () => app.query(SQL),
    saved: async (id: GoalId = HOLIDAY) =>
      (await goalSavedTotals({ query: app.query }, { id, currency: CAD })).saved,
  };
}
