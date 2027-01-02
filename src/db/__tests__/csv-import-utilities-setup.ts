/** The two kinds of person, what the person did to the built-in "Utilities", and where Entries land. */
import {
  planCategoryArchive,
  planLevelMove,
  utcMillis,
  type Category,
  type CategoryId,
} from '@/domain';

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
