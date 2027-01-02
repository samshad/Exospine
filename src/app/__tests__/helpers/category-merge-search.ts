/** Steps for "Search categories" in the Merge dialog of a Category (#988). */
import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import type { CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { FULL_PERSON, openApp } from './category-picker';

/** Id, Category, Subcategory and amount. Each amount is a power of two times 100. */
type Stored = readonly [string, string, string | null, number];

/** Six Entries: two in Pets (one of them under Vet), four elsewhere. */
const ENTRIES: readonly Stored[] = [
  ['h1', 'cat-health', 'cat-health-dentist', 400],
  ['h2', 'cat-housing', 'cat-housing-rent', 800],
  ['p1', 'cat-pets', null, 100],
  ['p2', 'cat-pets', 'cat-pets-vet', 200],
  ['q1', 'cat-personal-care', 'cat-personal-care-haircut-and-salon', 3200],
  ['s1', 'cat-shopping', null, 1600],
];

const SEED: readonly Statement[] = [
  ...FULL_PERSON,
  ...entrySeed(
    ENTRIES.map(([id, category, sub, amount]) =>
      testEntry({
        id: id as EntryId,
        categoryId: category as CategoryId,
        subcategoryId: sub as CategoryId | null,
        amount: amount as MinorUnits,
        occurredOn: '2026-12-01' as CivilDate,
      }),
    ),
  ),
];

/** Archives the ready-made Categories or Subcategories of these ids without "cat-". */
export const archived = (...keys: readonly string[]): Statement[] =>
  keys.map((key) => ({
    sql: 'UPDATE categories SET is_archived = 1 WHERE id = ?',
    params: [`cat-${key}`],
  }));

/** The rows of `entriesOf` when only the Entries of `moved` got a new Category and Subcategory. */
export const afterMove = (moved: Readonly<Record<string, readonly [string, string | null]>>) =>
  ENTRIES.map(([id, category, sub, amount]) => ({
    id,
    category_id: moved[id]?.[0] ?? category,
    subcategory_id: moved[id] === undefined ? sub : moved[id][1],
    amount,
  }));

/** The editor of one Category; `extra` is added to the person. */
export async function openMergeEditor(categoryId: string, extra: readonly Statement[] = []) {
  const app = openApp(`/settings/categories/${categoryId}`, [...SEED, ...extra]);
  await screen.findByLabelText('Category name');

  const picker = () => screen.getByRole('dialog', { name: /^Merge ".*" into$/ });
  const field = () => within(picker()).getByRole('searchbox', { name: 'Search categories' });
  const queryField = () => within(picker()).queryByRole('searchbox', { name: 'Search categories' });
  const confirmOf = (name: string) =>
    screen.findByRole('dialog', { name: `Merge into "${name}"?` });

  return {
    ...app,
    picker,
    field,
    queryField,
    confirmOf,
    /** The Categories the dialog offers, in their order. */
    rows: () =>
      within(picker())
        .getAllByRole('button')
        .map((button) => button.textContent)
        .filter((name) => name !== 'Cancel'),
    status: () => within(picker()).getByRole('status').textContent,
    startMerge: async () => {
      await app.user.click(screen.getByRole('button', { name: 'Actions' }));
      await app.user.click(await screen.findByRole('menuitem', { name: /^Merge / }));
      await screen.findByRole('dialog', { name: /^Merge ".*" into$/ });
    },
    search: async (text: string) => {
      await app.user.clear(field());
      await app.user.type(field(), text);
    },
    tap: (name: string) => app.user.click(within(picker()).getByRole('button', { name })),
    /** Presses "Merge" in the confirm dialog of that target and waits for the answer. */
    confirm: async (name: string) => {
      const dialog = await confirmOf(name);
      const button = within(dialog).getByRole('button', { name: 'Merge' });
      await waitFor(() => {
        expect(button).toBeEnabled();
      });
      await app.user.click(button);
      expect(await screen.findByText(`Merged into ${name}`)).toBeVisible();
    },
    entriesOf: () =>
      app.query('SELECT id, category_id, subcategory_id, amount FROM entries ORDER BY id'),
    /** The number of all Entries and the sum of their amounts. */
    totals: () => app.query('SELECT count(*) AS n, sum(amount) AS total FROM entries'),
  };
}
