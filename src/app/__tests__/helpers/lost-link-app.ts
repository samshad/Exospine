/** Entries whose Budget or Goal link a Restore or an Undo cannot keep (#700). */
import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { BudgetId, CivilDate, Entry, EntryId, GoalId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { expect } from 'vitest';

import { toasts } from './bulk-undo';
import type { openKeptApp } from './kept-app';

type App = Awaited<ReturnType<typeof openKeptApp>>;
/** What a flow needs, so that a second render over one database can drive it too. */
type Driven = Pick<App, 'user' | 'settle' | 'go'> & {
  readonly query: (sql: string) => Promise<readonly unknown[]>;
};

export const TRIP = testGoal({ id: 'g1' as GoalId, name: 'Trip' });
export const FOOD = testBudget({
  id: 'food' as BudgetId,
  name: 'Food',
  kind: 'manual',
  startDate: '2026-12-01' as CivilDate,
});

export const ON_GOAL = { goalId: TRIP.id };
export const ON_BUDGET = { manualBudgetId: FOOD.id };

export const item = (id: string, over: Partial<Entry> = {}) =>
  testEntry({
    id: id as EntryId,
    title: `Lunch ${id}`,
    occurredOn: '2026-12-05' as CivilDate,
    categoryId: null,
    ...over,
  });

/** The live Goal and Budget beside `entries`. */
export const linkedSeed = (entries: readonly Entry[]): Statement[] => [
  goalStatement(TRIP),
  budgetStatement(FOOD),
  ...entrySeed(entries),
];

/** The Goal takes another currency, as beside an open toast (ADR 0005). */
export const GOAL_TO_EUR: Statement = { sql: "UPDATE goals SET currency = 'EUR'" };

export const links = (app: Pick<Driven, 'query'>) =>
  app.query('SELECT id, goal_id AS goal, manual_budget_id AS budget FROM entries ORDER BY id');

/** What the toasts say about a Restore or an Undo, or about a link. */
export const said = () => toasts().filter((text) => /restored|undone|link/i.test(text));

/** Ticks `titles` on Entries, deletes them, and hands back the Undo of the toast. */
export async function deleteEntries(
  app: Pick<Driven, 'user' | 'query' | 'settle'>,
  titles: readonly string[],
) {
  for (const title of titles) {
    await app.user.click(await screen.findByRole('checkbox', { name: `Select ${title}` }));
  }
  await app.user.click(await screen.findByRole('button', { name: 'Delete' }));
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  expect(await app.query('SELECT id FROM entries')).toEqual([]);
  return undo;
}

/** Deletes the Budget Food from the Manage list. */
export async function deleteBudget(app: Pick<Driven, 'user' | 'go' | 'settle'>) {
  await app.go('/plan/budgets');
  const row = (await screen.findByRole('link', { name: 'Food' })).closest('li');
  if (row === null) throw new Error('No row for Food');
  await app.user.click(within(row).getByRole('button', { name: 'Delete budget' }));
  await app.settle();
}
