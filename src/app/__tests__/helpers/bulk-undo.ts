/** A bulk action on one Entry, then its Undo while storage refuses (#700). */
import {
  accountStatement,
  categorySeed,
  entrySeed,
  testAccount,
  testCategory,
  testEntry,
} from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, BudgetId, CategoryId, CivilDate, EntryId, GoalId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { openKeptApp } from './kept-app';
import { editor } from './schedule-app';

export type App = Awaited<ReturnType<typeof openKeptApp>>;

const food = 'cat-food' as CategoryId;

interface Action {
  readonly path: string;
  /** Copy is offered off a Closed Account only. */
  readonly closed?: boolean;
  readonly run: (app: App) => Promise<void>;
  /** What the toast of the action says. */
  readonly done: RegExp;
}

const press = async (app: App, name: string) => {
  await app.user.click(await screen.findByRole('button', { name }));
};

async function pickSavings(app: App, button: string, confirm: string) {
  await press(app, button);
  const dialog = within(await screen.findByRole('dialog'));
  await app.user.click(dialog.getByRole('combobox', { name: 'Account' }));
  await app.user.click(await screen.findByRole('option', { name: 'Savings · CAD' }));
  await app.user.click(dialog.getByRole('button', { name: confirm }));
}

export const ACTIONS = {
  category: {
    path: '/entries',
    done: /changed to Housing/,
    run: async (app) => {
      await press(app, 'Category');
      const dialog = within(await screen.findByRole('dialog'));
      await app.user.click(dialog.getByRole('button', { name: 'Housing' }));
      await app.user.click(dialog.getByRole('button', { name: 'Change' }));
    },
  },
  move: {
    path: '/entries',
    done: /moved to Savings/,
    run: (app) => pickSavings(app, 'Account', 'Move'),
  },
  'remove from a budget': {
    path: '/entries?budget=bud-food',
    done: /^Removed 1 entry/,
    run: (app) => press(app, 'Remove from this budget'),
  },
  'remove from a goal': {
    path: '/plan/goals/g1',
    done: /^Removed 1 entry/,
    run: (app) => press(app, 'Remove from this goal'),
  },
  copy: {
    path: '/entries',
    closed: true,
    done: /copied to Savings/i,
    run: (app) => pickSavings(app, 'Copy to account…', 'Copy'),
  },
} satisfies Record<string, Action>;

export type ActionName = keyof typeof ACTIONS;

/** Rent is ticked, the action is done, and its Undo is pressed while storage refuses. */
export async function undoKept(name: ActionName) {
  const action: Action = ACTIONS[name];
  const goal = action.path.startsWith('/plan/goals');
  const app = await openKeptApp('/entries', [
    accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings' })),
    accountStatement(
      testAccount({ id: 'old' as AccountId, name: 'Old', isClosed: action.closed === true }),
    ),
    ...categorySeed([testCategory({ id: food, name: 'Food' })]),
    budgetStatement(
      testBudget({
        id: 'bud-food' as BudgetId,
        name: 'Meals',
        startDate: '2026-12-01' as CivilDate,
        includedCategoryIds: [food],
      }),
    ),
    goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' })),
    ...entrySeed([
      testEntry({
        id: 'w1' as EntryId,
        title: 'Rent',
        accountId: 'old' as AccountId,
        categoryId: food,
        // A Goal's Entry counts in no Budget.
        goalId: goal ? 'g1' : null,
        occurredOn: '2026-12-05' as CivilDate,
      }),
    ]),
  ]);
  await app.go(action.path);
  await app.user.click(await screen.findByRole('checkbox', { name: 'Select Rent' }));
  await action.run(app);
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  return app;
}

/** The Entry that the Undo writes: Rent, or the copy it takes away. */
export async function written(app: App, name: ActionName) {
  const rows = await app.query<{ id: string }>('SELECT id FROM entries ORDER BY id = ?', ['w1']);
  const id = name === 'copy' ? rows.find((row) => row.id !== 'w1')?.id : 'w1';
  if (id === undefined) throw new Error('no such Entry');
  return id;
}

export async function openEditor(app: App, id: string) {
  await app.go(`/entries/${id}`);
  const dialog = await editor('Edit entry');
  await within(dialog).findByLabelText('Amount');
  await app.settle();
  return within(dialog);
}

export const stored = (app: App) =>
  app.query(
    `SELECT id = 'w1' AS original, title, account_id, category_id, excluded_budget_ids, goal_id
     FROM entries ORDER BY id <> 'w1'`,
  );

export const markers = (app: App) => app.query('SELECT * FROM delete_markers');

export const binned = async (app: App) => {
  const rows = await app.query<{ rows: string }>('SELECT rows_json AS rows FROM recently_deleted');
  return rows.flatMap(({ rows: json }) => (JSON.parse(json) as { rows: object[] }).rows);
};

export const toasts = () =>
  [...document.querySelectorAll('[data-sonner-toast]')].map((one) => one.textContent);

/** Waits until the one toast on the screen says this. */
export const expectToast = (says: RegExp) =>
  waitFor(() => {
    expect(toasts()).toEqual([expect.stringMatching(says)]);
  });
