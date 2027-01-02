/** Category, remove from budget or goal, and copy on an Entry whose Undo is kept (#700). */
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
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { keepUndo } from './helpers/kept-bulk';
import { startClock } from './helpers/schedule-app';

let opened: { readonly stop: () => void } | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const food = 'cat-food' as CategoryId;

/** Rent is paid, its Undo is kept, and Rent is ticked in the list at `path`. */
async function ticked(path: string, closed = false) {
  const app = await openKeptApp('/entries/scheduled', [
    accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings' })),
    accountStatement(testAccount({ id: 'old' as AccountId, name: 'Old' })),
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
        goalId: path.startsWith('/plan/goals') ? 'g1' : null,
        status: 'scheduled',
        occurredOn: '2026-12-05' as CivilDate,
        dueOn: '2026-12-05' as CivilDate,
        scheduleKind: 'upcoming',
      }),
    ]),
  ]);
  opened = app;
  await keepUndo(app);
  // Copy is offered off a Closed Account only; a payment cannot be marked on one.
  if (closed) await app.meanwhile([{ sql: "UPDATE accounts SET is_closed = 1 WHERE id = 'old'" }]);
  await app.go(path);
  await app.lookAgain();
  await app.user.click(await screen.findByRole('checkbox', { name: 'Select Rent' }));
  return app;
}

type App = Awaited<ReturnType<typeof ticked>>;

const stored = (app: App) =>
  app.query(
    `SELECT status, occurred_on, category_id, excluded_budget_ids, goal_id, account_id
     FROM entries ORDER BY id`,
  );

const WAITS = { status: 'scheduled', occurred_on: '2026-12-05' };

/** Storage still refuses at the press, or works again but the Undo was not tried yet. */
const STORAGE = ['refusing', 'working'] as const;

/** The press; then storage works and what was kept is tried. */
async function pressed(app: App, storage: (typeof STORAGE)[number], press: () => Promise<void>) {
  if (storage === 'working') app.work();
  await press();
  await app.settle();
  await app.mend();
  await app.retry();
}

/** Category in the Selection bar, changed to Housing, unless no dialog opens. */
async function changeToHousing(app: App) {
  await app.user.click(await screen.findByRole('button', { name: 'Category' }));
  // It opens once the use of the Categories is counted (#979).
  const open = await screen.findByRole('dialog').catch(() => null);
  if (open === null) return;
  const dialog = within(open);
  await app.user.click(dialog.getByRole('button', { name: 'Housing' }));
  await app.user.click(dialog.getByRole('button', { name: 'Change' }));
  await app.settle();
}

it.each(STORAGE)('a category change tells the truth, storage %s', async (storage) => {
  const app = await ticked('/entries');
  await pressed(app, storage, () => changeToHousing(app));
  const [row] = await stored(app);
  expect(row).toMatchObject(WAITS);
  if (screen.queryByText('1 changed to Housing.') !== null) {
    expect(row).toMatchObject({ category_id: 'cat-housing' });
  }
});

it('a category change is not dropped: pressed again once storage works, it is stored', async () => {
  const app = await ticked('/entries');
  await changeToHousing(app);
  // The change is not kept beside the Undo, where it would be dropped without a word.
  expect(app.unsaved()).toBe(1);
  await app.mend();
  await changeToHousing(app);
  expect(await screen.findByText('1 changed to Housing.')).toBeVisible();
  expect(await stored(app)).toMatchObject([{ ...WAITS, category_id: 'cat-housing' }]);
});

it.each(STORAGE)('remove from a budget tells the truth, storage %s', async (storage) => {
  const app = await ticked('/entries?budget=bud-food');
  await pressed(app, storage, async () => {
    await app.user.click(await screen.findByRole('button', { name: 'Remove from this budget' }));
  });
  const [row] = await stored(app);
  expect(row).toMatchObject(WAITS);
  if (screen.queryByText(/^Removed 1 entry/) !== null) {
    expect(row?.excluded_budget_ids).toContain('bud-food');
  }
});

it.each(STORAGE)('remove from a goal tells the truth, storage %s', async (storage) => {
  const app = await ticked('/plan/goals/g1');
  await pressed(app, storage, async () => {
    await app.user.click(await screen.findByRole('button', { name: 'Remove from this goal' }));
  });
  const [row] = await stored(app);
  expect(row).toMatchObject(WAITS);
  if (screen.queryByText(/^Removed 1 entry/) !== null) {
    expect(row).toMatchObject({ goal_id: null });
  }
});

it.each(STORAGE)('a copy is not made from the paid row, storage %s', async (storage) => {
  const app = await ticked('/entries', true);
  await pressed(app, storage, async () => {
    await app.user.click(await screen.findByRole('button', { name: 'Copy to account…' }));
    if (screen.queryByRole('dialog') === null) return;
    const dialog = within(screen.getByRole('dialog'));
    await app.user.click(dialog.getByRole('combobox', { name: 'Account' }));
    await app.user.click(await screen.findByRole('option', { name: 'Savings · CAD' }));
    await app.user.click(dialog.getByRole('button', { name: 'Copy' }));
  });
  const [original, ...copies] = await stored(app);
  expect(original).toMatchObject(WAITS);
  // A copy of the row as it was before the Undo would be paid on the day of that payment.
  for (const copy of copies) expect(copy).toMatchObject(WAITS);
});
