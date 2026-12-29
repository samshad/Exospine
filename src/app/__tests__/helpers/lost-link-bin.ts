/** Recently Deleted over a database the test keeps, so that a fresh app can open it again (#700). */
import type { Statement } from '@/db';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { createMemoryClient, entrySeed } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import {
  buildDeleteBundle,
  type BudgetId,
  type CurrencyCode,
  type DeleteTarget,
  type GoalId,
  utcMillis,
} from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { expect } from 'vitest';

import { account, itemRow, lunch, NOW } from './bin-app';
import { toasts } from './close-kept';
import { memoryStart, ONBOARDED, renderApp } from './render-app';

export const BUDGET = 'bud' as BudgetId;
export const GOAL = 'g1' as GoalId;
export const budget = testBudget({ id: BUDGET, name: 'Eating out', kind: 'manual' });
export const goalIn = (currency = 'CAD') =>
  testGoal({ id: GOAL, name: 'Holiday', currency: currency as CurrencyCode });

export const liveBudget = budgetStatement(budget);
export const liveGoal = (currency?: string) => goalStatement(goalIn(currency));

export const budgetTarget: DeleteTarget = {
  type: 'budget',
  budget,
  limits: [],
  manualEntryIds: [],
  excludedEntryIds: [],
};
export const goalTarget = (currency?: string): DeleteTarget => ({
  type: 'goal',
  goal: goalIn(currency),
  entries: [],
});

/** An Entry on the closed Account "Old". */
export const onClosed = (over: Parameters<typeof lunch>[1] = {}) =>
  lunch('e1', { accountId: 'old' as never, ...over });

const BIN_PATH = '/settings/recently-deleted';

/** Every target is stored and then deleted alone; `live` stays in the database. */
function seedOf(targets: readonly DeleteTarget[], live: readonly Statement[]): Statement[] {
  const entries = targets.flatMap((target) =>
    target.type === 'entry' ? [target.entry] : target.type === 'transfer' ? [...target.halves] : [],
  );
  const stored = targets.flatMap((target) =>
    target.type === 'budget'
      ? [budgetStatement(target.budget)]
      : target.type === 'goal'
        ? [goalStatement(target.goal)]
        : [],
  );
  return [
    ...ONBOARDED,
    account('chq', 'Chequing'),
    account('old', 'Old', true),
    ...live,
    ...stored,
    ...entrySeed(entries),
    ...targets.flatMap((target, index) =>
      deleteBundleStatements(
        buildDeleteBundle([target], utcMillis(NOW - 1000 - index), `d${String(index)}`),
      ),
    ),
  ];
}

/** The app on Recently Deleted, reached from Settings. `again()` is a reload on the same data. */
export async function openLostLinkBin(
  targets: readonly DeleteTarget[],
  live: readonly Statement[] = [],
) {
  const client = await createMemoryClient();
  const open = () => Promise.resolve(client);
  const first = renderApp({
    path: BIN_PATH,
    from: '/settings',
    start: memoryStart(seedOf(targets, live), undefined, open),
  });
  const user = userEvent.setup();
  const restore = async (title: string) => {
    await user.click(within(await itemRow(title)).getByRole('button', { name: 'Restore' }));
  };
  const choose = async (dialog: string, button: string) => {
    const found = within(await screen.findByRole('dialog', { name: dialog }));
    await user.click(found.getByRole('button', { name: button }));
  };
  /** In "Account is closed": picks Chequing, then restores. */
  const pickChequing = async () => {
    const found = within(await screen.findByRole('dialog', { name: 'Account is closed' }));
    await user.click(found.getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: 'Chequing · CAD' }));
    await user.click(found.getByRole('button', { name: 'Restore' }));
  };
  const links = () =>
    client.query(
      'SELECT account_id AS a, manual_budget_id AS b, goal_id AS g FROM entries ORDER BY id',
    );
  const binned = async () =>
    (
      await client.query<{ title: string }>('SELECT title FROM recently_deleted ORDER BY title')
    ).map((row) => row.title);
  const reload = async () => {
    // A real reload also empties the toast store, which lives in the module and outlives an unmount.
    toast.dismiss();
    await waitFor(() => {
      expect(toasts()).toEqual([]);
    });
    first.unmount();
    return renderApp({ path: BIN_PATH, start: memoryStart([], undefined, open) });
  };
  return { ...first, client, user, restore, choose, pickChequing, links, binned, reload };
}

/** The row has left the page, and `message` is the one toast, whole. */
export async function says(title: string, message: string) {
  expect(await screen.findByText(message)).toBeVisible();
  await waitFor(() => {
    expect(screen.queryByRole('listitem', { name: title })).toBeNull();
  });
  expect(toasts()).toEqual([message]);
}
