/** Steps for the long list of Categories in the Budget editor (R20, R22). Today is 2 January 2027. */
import type { Statement } from '@/db';
import { categorySeed, entrySeed, testCategory, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { Budget, BudgetId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { OLD_PERSON, openApp, TODAY, type App } from './category-picker';

/** One Entry of `cents` for a main Category, and for one of its Subcategories when given. */
export const spending = (cents: number, main: string, sub?: string, on = TODAY) =>
  testEntry({
    id: `e-${sub ?? main}-${on}` as EntryId,
    title: `Spent on ${sub ?? main}`,
    categoryId: main as CategoryId,
    subcategoryId: sub === undefined ? null : (sub as CategoryId),
    amount: cents as MinorUnits,
    occurredOn: on as CivilDate,
  });

/** Each amount is twice the one before, so every set of Entries has a sum of its own: 511.00. */
export const ENTRIES: readonly Statement[] = entrySeed([
  spending(100, 'cat-pets'),
  spending(200, 'cat-pets', 'cat-pets-pet-food'),
  spending(400, 'cat-utilities'),
  spending(800, 'cat-utilities', 'cat-utilities-electricity'),
  spending(1600, 'cat-utilities', 'cat-utilities-internet'),
  spending(3200, 'cat-groceries', 'cat-groceries-bakery'),
  spending(6400, 'cat-groceries'),
  spending(12800, 'cat-health'),
  spending(25600, 'cat-health', 'cat-health-dentist'),
]);

const subsOf = (main: string, names: readonly string[]) =>
  names.map((name, place) =>
    testCategory({
      id: `${main}-z${String(place)}` as CategoryId,
      name,
      parentId: main as CategoryId,
      sortOrder: place,
    }),
  );
const numbered = (word: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${word} ${String(i + 1)}`);

/**
 * The old 12 (9 of them expense) with 15 Subcategories under Groceries and `health` under Health, and
 * Business Costs with 3 more, which is left out without a business Book: 9 + 15 + `health` rows.
 */
export const rowsPerson = (health: 6 | 7, transport: readonly string[] = []): Statement[] => [
  ...OLD_PERSON,
  ...categorySeed([
    ...subsOf('cat-groceries', numbered('Crumb', 15)),
    ...subsOf(
      'cat-health',
      ['Quokka north', 'Quokka south', 'Wombat', ...numbered('Pebble', 4)].slice(0, health),
    ),
    ...subsOf('cat-transport', transport),
    testCategory({ id: 'cat-business-costs' as CategoryId, name: 'Business Costs' }),
    ...subsOf('cat-business-costs', numbered('Ledger', 3)),
  ]),
];

/** A monthly expense Budget "Trip", id "b", counting from October 2026; today is in January 2027. */
export const trip = (over: Partial<Budget> = {}): Statement =>
  budgetStatement(
    testBudget({
      id: 'b' as BudgetId,
      name: 'Trip',
      startDate: '2026-10-01' as CivilDate,
      amount: 100000 as MinorUnits,
      ...over,
    }),
  );

/** Category ids as a Budget's lists hold them. */
export const categoryIds = (...list: readonly string[]) => list.map((id) => id as CategoryId);

export const rename = (app: App) => app.user.type(here().getByLabelText('Budget name'), ' 2');

export const limitOn = (category: string): Statement => ({
  sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
    VALUES ('b', ?, 5000, NULL, 0)`,
  params: [category],
});

export type Mode = 'Only selected' | 'All except';

const dialog = () => screen.getByRole('dialog', { name: /budget$/ });
const here = () => within(dialog());
const field = () => here().getByRole('searchbox', { name: 'Search categories' });
const labelOf = (box: HTMLElement) => (box as HTMLInputElement).labels?.[0]?.textContent ?? '';
const named = (options: { checked?: boolean }) =>
  here()
    .queryAllByRole('checkbox', options)
    .map(labelOf)
    .filter((name) => name !== 'Cash');
const showButtons = () => here().queryAllByRole('button', { name: /^Show \d+ subcategor/ });

/** What a person finds in the editor; "Cash" is the Account, not a Category. */
export const editor = {
  field,
  queryField: () => here().queryByRole('searchbox', { name: 'Search categories' }),
  /** What is said aloud under the field. */
  status: () => field().nextElementSibling?.textContent,
  rows: () => named({}),
  ticked: () => named({ checked: true }),
  box: (name: string) => here().getByRole('checkbox', { name }),
  buttons: () => showButtons().map((button) => button.textContent),
  /** The first "Show ... subcategories" button after the row of a main Category. */
  showUnder: (main: string) => {
    const row = here().getByRole('checkbox', { name: main });
    const next = showButtons().find(
      (button) => row.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    if (next === undefined) throw new Error(`No button after ${main}.`);
    return next;
  },
};

export const toggle = (app: App, name: string) => app.user.click(editor.box(name));

export async function type(app: App, text: string) {
  await app.user.clear(field());
  if (text !== '') await app.user.type(field(), text);
}

export const pickMode = (app: App, mode: Mode | 'All') =>
  app.user.click(here().getByRole('radio', { name: mode }));

/** A new Budget, valid but for nothing: name and amount are filled, `mode` is pressed. */
export async function openNew(person: readonly Statement[], mode: Mode) {
  const app = openApp('/plan/budgets/new', [...person]);
  await screen.findByRole('dialog', { name: 'New budget' });
  await app.user.type(here().getByLabelText('Budget name'), 'Trip');
  await app.user.type(here().getByLabelText('Amount'), '1000');
  await pickMode(app, mode);
  await waitFor(() => {
    expect(named({}).length).toBeGreaterThan(0);
  });
  return app;
}

/** The edit form of the Budget `trip` of the seed, once its fields are there. */
export async function editStored(app: App) {
  await app.go('/plan/budgets/b/edit');
  await screen.findByRole('dialog', { name: 'Edit budget' });
  await waitFor(() => {
    expect(here().getByLabelText('Budget name')).toHaveValue('Trip');
  });
}

export async function openStored(seed: readonly Statement[]) {
  const app = openApp('/accounts', seed);
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await editStored(app);
  return app;
}

export const listShown = () =>
  waitFor(() => {
    expect(named({}).length).toBeGreaterThan(0);
  });

export async function save(app: App) {
  await app.user.click(here().getByRole('button', { name: 'Save' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: /budget$/ })).toBeNull();
  });
}

const ids = (json: unknown) => (JSON.parse(String(json)) as string[]).toSorted();

/** The two stored lists of the one Budget, sorted, and its id. */
export async function stored(app: App) {
  const rows = await app.query(
    'SELECT id, included_category_ids AS inc, excluded_category_ids AS exc FROM budgets',
  );
  expect(rows).toHaveLength(1);
  const [row] = rows;
  return { id: String(row?.id), included: ids(row?.inc), excluded: ids(row?.exc) };
}

/** The lists as `mode` with these picks stores them. */
export const picks = (mode: Mode, ...picked: readonly string[]) => ({
  included: mode === 'Only selected' ? [...picked].toSorted() : [],
  excluded: mode === 'All except' ? [...picked].toSorted() : [],
});

const spentIs = (amount: string) =>
  waitFor(() => {
    const term = screen.getAllByText('Spent').find((element) => element.tagName === 'DT');
    expect(term?.nextElementSibling?.textContent).toBe(amount);
  });

/** The Budget's page says this amount, after Reload and again after leaving and coming Back. */
export async function spentStays(app: App, amount: string) {
  const { id } = await stored(app);
  app.reload(`/plan/budgets/${id}`);
  await spentIs(amount);
  app.reload();
  await spentIs(amount);
  await app.go('/accounts');
  await app.back();
  await spentIs(amount);
}
