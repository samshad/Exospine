/** Steps for "Watch categories" on the history of the Budget "food" (#988). */
import type { Statement } from '@/db';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, CivilDate } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { openApp, type App } from './category-picker';

/** A monthly expense Budget of the Home Book from October 2026. */
export const FOOD: Statement = budgetStatement(
  testBudget({
    id: 'food' as BudgetId,
    name: 'Food',
    startDate: '2026-10-01' as CivilDate,
  }),
);

/** The Budget counts only these Categories. */
export const picked = (...ids: readonly string[]): Statement => ({
  sql: "UPDATE budgets SET included_category_ids = ? WHERE id = 'food'",
  params: [JSON.stringify(ids)],
});

/** The Categories watched before the test begins. */
export const watching = (...ids: readonly string[]): Statement => ({
  sql: 'INSERT INTO device_preferences (key, value) VALUES (?, ?)',
  params: ['budgetWatched:food', ids.join(',')],
});

export const openHistory = (person: readonly Statement[], ...more: readonly Statement[]) =>
  openApp('/plan/budgets/food/history', [...person, FOOD, ...more]);

/** The ids in the stored row, sorted; none when there is no row. */
export async function stored(app: App): Promise<string[]> {
  const rows = await app.query(
    "SELECT value FROM device_preferences WHERE key = 'budgetWatched:food'",
  );
  return String(rows[0]?.value ?? '')
    .split(',')
    .filter((id) => id !== '')
    .sort();
}

export const watchButton = (count = 0) =>
  screen.findByRole('button', {
    name: count === 0 ? 'Watch categories' : `Watch categories (${String(count)})`,
  });

/** Presses the button with `count` watched Categories, and gives what the dialog holds. */
export async function openWatch(app: App, count = 0) {
  await app.user.click(await watchButton(count));
  const dialog = await screen.findByRole('dialog', { name: 'Watch categories' });
  const here = within(dialog);
  const field = () => here.getByRole('searchbox', { name: 'Search categories' });
  const gone = () =>
    waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Watch categories' })).toBeNull();
    });
  const named = (box: HTMLElement) => box.closest('label')?.textContent ?? '';
  const press = (name: 'Done' | 'Clear' | 'Close') =>
    app.user.click(here.getByRole('button', { name }));
  return {
    field,
    press,
    gone,
    /** What is said aloud under the field. */
    status: () => here.getByRole('status').textContent,
    rows: () => here.queryAllByRole('checkbox').map(named),
    ticked: () => here.queryAllByRole('checkbox', { checked: true }).map(named),
    box: (name: string) => here.getByRole('checkbox', { name }),
    toggle: (name: string) => app.user.click(here.getByRole('checkbox', { name })),
    type: async (text: string) => {
      await app.user.clear(field());
      if (text !== '') await app.user.type(field(), text);
    },
    done: async () => {
      await press('Done');
      await gone();
    },
  };
}
