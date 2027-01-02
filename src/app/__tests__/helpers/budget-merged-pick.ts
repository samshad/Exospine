/** A Budget form over Categories that are merged behind it. */
import type { ReadClient } from '@/db/client/db-client';
import { listCategories } from '@/db/repositories/categories-repository';
import { mergeCategoryStatements } from '@/db/repositories/category-merge-statements';
import { categorySeed, testCategory } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { type BudgetId, type CategoryId, utcMillis } from '@/domain';
import { CATEGORY_GONE_TEXT } from '@/shared/lib/category-gone-text';
import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { expectKept, openKeptApp } from './kept-app';

export const GROC = 'x-groc' as CategoryId;
export const RENT = 'x-rent' as CategoryId;
export const FUN = 'x-fun' as CategoryId;
export const FOOD = 'x-food' as CategoryId;
const SEED = categorySeed([
  testCategory({ id: GROC, name: 'Zed Groc' }),
  testCategory({ id: RENT, name: 'Zed Rent' }),
  testCategory({ id: FUN, name: 'Zed Fun' }),
  testCategory({ id: FOOD, name: 'Zed Food' }),
]);
/** The read of the Budget list: slowed, so that only the Categories are read again. */
const BUDGET_LIST = 'FROM budgets ORDER BY sort_order';

export const MODES = [
  {
    mode: 'Only selected',
    other: 'All except',
    column: 'included_category_ids',
    of: 'includedCategoryIds',
  },
  {
    mode: 'All except',
    other: 'Only selected',
    column: 'excluded_category_ids',
    of: 'excludedCategoryIds',
  },
] as const;
export type Mode = (typeof MODES)[number];

type App = Awaited<ReturnType<typeof openKeptApp>>;
let app: App | undefined;
/** A Budget of its own per test: a form left waiting would hold the next one of the same id. */
let made = 0;

export function closeApp() {
  app?.stop();
  app = undefined;
}
function open(): App {
  if (app === undefined) throw new Error('No app is open.');
  return app;
}

export const form = (name = 'Edit budget') => within(screen.getByRole('dialog', { name }));
/** The list comes once the use and the spending of the Categories are read (#984). */
export const tick = async (name: string, dialog?: string) =>
  open().user.click(await form(dialog).findByRole('checkbox', { name }));
export const pickMode = (name: string, dialog?: string) =>
  open().user.click(form(dialog).getByRole('radio', { name }));
export const rename = () => open().user.type(form().getByLabelText('Budget name'), 'x');
export const saveButton = (dialog?: string) => form(dialog).getByRole('button', { name: 'Save' });

async function start(statements: Parameters<typeof openKeptApp>[1]) {
  app = await openKeptApp('/accounts', [...SEED, ...statements]);
  await screen.findByRole('navigation', { name: 'Workspaces' });
  return app;
}

/** The form of a stored Budget, with `picks` in the list of `mode`; none: the Budget is "All". */
export async function openForm({ of }: Mode, picks: CategoryId[] = [GROC, RENT, FUN]) {
  const id = `trip-${String((made += 1))}` as BudgetId;
  const budget = testBudget({ id, name: 'Trip', [of]: picks });
  const opened = await start([budgetStatement(budget)]);
  await opened.go(`/plan/budgets/${id}/edit`);
  await screen.findByRole('dialog', { name: 'Edit budget' });
  await form().findByLabelText('Budget name');
  await form().findByRole('radio', { name: 'All' });
  if (picks.length > 0) await form().findByRole('checkbox', { name: 'Zed Rent' });
}

/** The form of a new Budget, filled but for its Categories. */
export async function openNewForm() {
  const opened = await start([]);
  await opened.go('/plan/budgets/new');
  await screen.findByRole('dialog', { name: 'New budget' });
  await opened.user.type(await form('New budget').findByLabelText('Budget name'), 'Zed New');
  await opened.user.type(form('New budget').getByLabelText('Amount'), '50');
}

/** Zed Groc is merged into Zed Food in the stored data. */
async function mergeStored() {
  const { query, meanwhile } = open();
  const client: ReadClient = { query };
  const all = await listCategories(client);
  const [source, target] = [GROC, FOOD].map((id) => all.find((category) => category.id === id));
  if (source === undefined || target === undefined) throw new Error('No Category to merge.');
  const merge = await mergeCategoryStatements(client, source, target, utcMillis(Date.now()));
  if (!merge.ok) throw new Error('The merge was refused.');
  await meanwhile(merge.value);
}

/** Save while storage refuses: the change is kept and the form waits. */
export async function keepSave() {
  open().refuse();
  await save();
  await expectKept('Edit budget', 'Save');
}

/** Storage works again, and the kept save is tried again. */
export const retry = () => open().mend();

/** The merge comes in behind the kept save, then storage works again. */
export async function mergeBehindAndRetry() {
  await mergeStored();
  await retry();
}

/** Zed Groc is merged into Zed Food behind the form, which then reads again. */
export async function mergeAndRead(budget: 'read' | 'not read' = 'read', dialog?: string) {
  const { slowReads, lookAgain } = open();
  await mergeStored();
  if (budget === 'not read') slowReads(BUDGET_LIST, 60_000, 1);
  await lookAgain();
  await waitFor(() => {
    expect(form(dialog).queryByRole('checkbox', { name: 'Zed Groc' })).toBeNull();
  });
}

/** A change to the stored Budget that the form has not made. */
export const elsewhere = (set: string) => open().meanwhile([{ sql: `UPDATE budgets SET ${set}` }]);

export async function save() {
  expect(saveButton()).toBeEnabled();
  await open().user.click(saveButton());
  await open().settle();
}

export async function stored({ column }: Mode) {
  const [row] = await open().query(`SELECT ${column} AS ids FROM budgets`);
  return (JSON.parse(String(row?.ids)) as string[]).toSorted();
}
export const row = () => open().query('SELECT * FROM budgets');
export const sorted = (...ids: CategoryId[]) => ids.map(String).toSorted();

/** How often the person reads "Saved.", the gone sentence, and that nothing was changed. */
export const read = () => ({
  saved: screen.queryAllByText('Saved.').length,
  gone: screen.queryAllByText(CATEGORY_GONE_TEXT).length,
  notSaved: screen.queryAllByText(/Nothing was changed/).length,
});
export const SAVED = { saved: 1, gone: 0, notSaved: 0 };
export const TOLD = { saved: 1, gone: 1, notSaved: 0 };
export const NOT_SAVED = { saved: 0, gone: 0, notSaved: 1 };
