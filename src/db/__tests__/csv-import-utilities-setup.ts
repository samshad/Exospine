/** The two kinds of person, what the person did to the built-in "Utilities", and where Entries land. */
import {
  planCategoryArchive,
  planLevelMove,
  utcMillis,
  type Category,
  type CategoryId,
  type Entry,
  type ImportPlan,
} from '@/domain';
import { expect } from 'vitest';

import type { Statement } from '../client/db-client';
import {
  archiveCategoryStatements,
  listCategories,
  updateCategoryStatements,
} from '../repositories/categories-repository';
import { deleteCategoryStatements } from '../repositories/category-delete-repository';
import { levelMoveStatements } from '../repositories/category-level-move-statements';
import { migrate } from '../schema/migrate';
import { createMemoryClient } from '../testing/memory-client';
import { firstRunSeed, newPersonSeed } from '../testing/seeds';
import type { openApp } from './csv-import-setup';

export const BUILT_IN = 'cat-utilities' as CategoryId;

export const FULL = {
  list: 'the full list',
  seed: newPersonSeed,
  name: 'Bills and Utilities',
  otherName: 'Utilities',
  size: 272,
};
export const OLD = {
  list: 'the old 12',
  seed: firstRunSeed,
  name: 'Utilities',
  otherName: 'Bills and Utilities',
  size: 12,
};

/** Where each Entry stands, with its money and date, and how many Categories exist. */
export async function landed(app: Awaited<ReturnType<typeof openApp>>, ids: readonly string[]) {
  const categories = await listCategories(app.client);
  const entries = await Promise.all(ids.map((id) => app.entry(id)));
  return {
    entries: entries.map((entry) => {
      const category = categories.find((c) => c.id === entry.categoryId);
      return {
        id: category?.id,
        name: category?.name,
        kind: category?.kind,
        parent: category?.parentId,
        sub: entry.subcategoryId,
        amount: entry.amount,
        direction: entry.direction,
        date: entry.occurredOn,
      };
    }),
    count: categories.length,
  };
}

type Change = (utilities: Category, all: readonly Category[]) => Statement[];

export const renamed: Change = (c) =>
  updateCategoryStatements({ ...c, name: 'Power and water' }, utcMillis(5));

export const switchedToIncome: Change = (c) =>
  updateCategoryStatements({ ...c, kind: 'income' }, utcMillis(5));

export const archived: Change = (c, all) =>
  archiveCategoryStatements(planCategoryArchive(c, all), utcMillis(5));

export const movedUnderHousing: Change = (c, all) => {
  const plan = planLevelMove({ categoryId: c.id, parentId: 'cat-housing' as CategoryId }, all);
  if (!plan.ok) throw new Error(`move refused: ${plan.error}`);
  return levelMoveStatements(plan.value, utcMillis(5), []);
};

export const deleted: Change = (category, all) =>
  deleteCategoryStatements(
    {
      type: 'category',
      category,
      subcategories: all.filter((c) => c.parentId === category.id),
      savedTitles: [],
      limits: [],
    },
    utcMillis(5),
    'delete-1',
  );

/** The seed plus what the person then did to the built-in Category. */
export async function seedAfter(seed: readonly Statement[], change: Change): Promise<Statement[]> {
  const scratch = await createMemoryClient();
  await migrate(scratch);
  await scratch.transaction([...seed]);
  const all = await listCategories(scratch);
  await scratch.close();
  const utilities = all.find((c) => c.id === BUILT_IN);
  if (utilities === undefined) throw new Error('no built-in Utilities');
  return [...seed, ...change(utilities, all)];
}

export const makeCategory = (id: string, name: string, kind: 'expense' | 'income'): Category => ({
  id: id as CategoryId,
  name,
  kind,
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 90,
  isArchived: false,
});

export const snapshot = (entry: Entry) => ({
  categoryId: entry.categoryId,
  subcategoryId: entry.subcategoryId,
  amount: entry.amount,
  direction: entry.direction,
  occurredOn: entry.occurredOn,
});

export const expectNoNewCategories = (plan: ImportPlan) => {
  expect(plan.newCategories).toEqual([]);
  expect(plan.categoriesToCreate).toEqual([]);
};

export async function seedEntries(app: Awaited<ReturnType<typeof openApp>>, csv: string) {
  const plan = app.planOf(csv);
  await app.save(plan);
  await app.knows(plan.entriesToSave.length);
  const ids = (await app.stored()).map((s) => s.id);
  const entries = await Promise.all(ids.map((id) => app.entry(id)));
  return {
    plan,
    ids,
    categories: await listCategories(app.client),
    snapshots: entries.map(snapshot),
  };
}

export async function expectUnchanged(
  app: Awaited<ReturnType<typeof openApp>>,
  ids: readonly string[],
  before: ReturnType<typeof snapshot>[],
) {
  const after = await Promise.all(ids.map((id) => app.entry(id)));
  expect(after.map(snapshot)).toEqual(before);
}

export async function addedLanded(
  app: Awaited<ReturnType<typeof openApp>>,
  beforeIds: readonly string[],
) {
  const addedIds = (await app.stored()).map((s) => s.id).filter((id) => !beforeIds.includes(id));
  return landed(app, addedIds);
}
