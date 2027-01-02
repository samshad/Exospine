/** Steps for the long list on the Category Limits page of the Budget "food" (#988). */
import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import type { BookId, CategoryId, CivilDate, EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { FOOD } from './budget-watch';
import { openApp, type App } from './category-picker';

export const LIMITS_PATH = '/plan/budgets/food/limits';

/** Limits in cents that are stored before the test begins. */
export const limits = (stored: Readonly<Record<string, number>>): Statement[] =>
  Object.entries(stored).map(([category, cents]) => ({
    sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
      VALUES ('food', ?, ?, NULL, 0)`,
    params: [category, cents],
  }));

/** One Entry of a Subcategory, in the Home Book unless another is named. */
export const spent = (sub: string, main: string, on: string, book?: BookId): Statement[] =>
  entrySeed([
    testEntry({
      id: `spent-${sub}-${on}` as EntryId,
      categoryId: main as CategoryId,
      subcategoryId: sub as CategoryId,
      occurredOn: on as CivilDate,
      ...(book === undefined ? {} : { bookId: book }),
    }),
  ]);

/** The page of the monthly expense Budget of 600.00 CAD that counts every expense Category. */
export const openLimits = (person: readonly Statement[], ...more: readonly Statement[]) =>
  openApp(LIMITS_PATH, [...person, FOOD, ...more]);

/** Every stored limit of the Budget, by Category id. */
export const storedLimits = async (app: App): Promise<Record<string, unknown>> => {
  const rows = await app.query(
    `SELECT category_id AS id, limit_amount AS amount, limit_share AS share
     FROM budget_category_limits WHERE budget_id = 'food'`,
  );
  return Object.fromEntries(rows.map((row) => [String(row.id), row.share ?? row.amount]));
};

export const waitStored = (app: App, expected: Readonly<Record<string, number>>) =>
  waitFor(async () => {
    expect(await storedLimits(app)).toEqual(expected);
  });

const NOT_A_ROW = /^(Show|Expand|Collapse) /;
const cards = () =>
  within(screen.getByRole('main'))
    .queryAllByRole('listitem')
    .filter((item) => !item.parentElement?.closest('li'));
const rowsIn = (card: HTMLElement) =>
  within(card)
    .queryAllByRole('button')
    .filter((button) => !NOT_A_ROW.test(button.textContent));
const nameOf = (row: HTMLElement) => row.querySelector('span')?.textContent ?? '';
const textOf = (row: HTMLElement) =>
  Array.from(row.querySelectorAll('span'), (span) => span.textContent).join(': ');

const cardOf = (main: string) => {
  const card = cards().find((item) => {
    const [head] = rowsIn(item);
    return head !== undefined && nameOf(head) === main;
  });
  if (card === undefined) throw new Error(`No card of ${main}`);
  return card;
};

/** What the list shows: "Pets: No limit", and "> Vet: $5.00 CAD" for a Subcategory under it. */
export const shown = () =>
  cards().flatMap((card) =>
    rowsIn(card).map((row, place) => `${place === 0 ? '' : '> '}${textOf(row)}`),
  );

/** The rows of one main Category's card, its own first. */
export const cardRows = (main: string) => rowsIn(cardOf(main)).map(textOf);

export const row = (name: string) => {
  const found = cards()
    .flatMap(rowsIn)
    .filter((button) => nameOf(button) === name);
  const [first] = found;
  if (first === undefined || found.length > 1) {
    throw new Error(`${String(found.length)} rows of ${name}`);
  }
  return first;
};

export const showButton = (main: string) =>
  within(cardOf(main)).getByRole('button', { name: /^Show \d+ subcategor/ });

export const field = () => screen.getByRole('searchbox', { name: 'Search categories' });
/** What is said aloud under the field; other status lines of the page are not it. */
export const status = () => field().nextElementSibling?.textContent;
export const allocated = () => screen.getByText(/^Allocated · /);

/** The page once its long list is there. */
export const loaded = () => screen.findByRole('searchbox', { name: 'Search categories' });

export async function search(app: App, text: string) {
  await app.user.clear(field());
  if (text !== '') await app.user.type(field(), text);
}

export async function openLimit(app: App, name: string) {
  await app.user.click(row(name));
  const dialog = await screen.findByRole('dialog', { name: 'Category limit' });
  expect(within(dialog).getByText(name)).toBeVisible();
  return within(dialog);
}

const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });

export async function setLimit(app: App, name: string, amount: string) {
  const dialog = await openLimit(app, name);
  await app.user.clear(dialog.getByLabelText('Limit (CAD)'));
  await app.user.type(dialog.getByLabelText('Limit (CAD)'), amount);
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await closed();
}

export async function removeLimit(app: App, name: string) {
  const dialog = await openLimit(app, name);
  await app.user.click(dialog.getByRole('button', { name: 'Remove limit' }));
  await closed();
}

/** Leaves the page for another one and comes back with Back. */
export async function leaveAndComeBack(app: App) {
  await app.go('/accounts');
  await waitFor(() => {
    expect(screen.queryByRole('searchbox', { name: 'Search categories' })).toBeNull();
  });
  await app.back();
  await loaded();
}
