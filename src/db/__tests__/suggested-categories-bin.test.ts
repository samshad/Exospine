// A ready-made Category that was deleted and is picked again in "Suggested categories".
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  buildDeleteBundle,
  type BudgetId,
  type CategoryId,
  type DeleteTarget,
  type EntryId,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';

import { useAddSuggestedCategories } from '../hooks/use-add-suggested-categories';
import { useDeleteCategory } from '../hooks/use-category-writes';
import { useUndoGroup } from '../hooks/use-delete-writes';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { listCategories } from '../repositories/categories-repository';
import {
  deleteCategoryStatements,
  getCategoryDeleteTarget,
} from '../repositories/category-delete-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { listSavedTitles } from '../repositories/saved-titles-repository';
import { planAddSuggestedCategories } from '../repositories/suggested-categories-repository';
import type { Database } from '../startup/start-database';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testBudget } from '../testing/budget-fixture';
import { testEntry } from '../testing/entry-fixture';
import { testLoan } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';

const PETS = 'cat-pets' as CategoryId;
const VET = 'cat-pets-vet' as CategoryId;

const pickOf = (id: CategoryId) => ({
  hasBusinessBook: false,
  categoryIds: id === PETS ? [PETS] : [],
  subcategoryIds: id === VET ? [VET] : [],
  customSubIds: id === VET ? { [VET]: 'own-vet' as CategoryId } : {},
});

/** A person with no Categories yet, so that everything ready-made is offered. */
async function openEmpty() {
  const database = await openBinDatabase();
  await writeBin(database, [{ sql: 'DELETE FROM categories', params: [] }]);
  return database;
}

const named = async (database: Database) =>
  (await listCategories(database.client)).map((c) => `${c.id} ${c.name}`).sort();
const binIds = async (database: Database) =>
  (await listAllBinItems(database.client)).map((item) => item.id).sort();
const stored = async (database: Database) => ({
  categories: await database.client.query('SELECT * FROM categories ORDER BY id'),
  bin: await binIds(database),
});

function screen(database: Database) {
  const { result } = renderHook(
    () => ({
      add: useAddSuggestedCategories(),
      del: useDeleteCategory(),
      undo: useUndoGroup(),
      restore: useRestoreItem(),
    }),
    { wrapper: wrapperFor(database) },
  );
  let presses = 0;
  return {
    add: (id: CategoryId) =>
      act(() =>
        result.current.add.mutateAsync({ actionId: `add-${String(++presses)}`, ...pickOf(id) }),
      ),
    press: async (id: CategoryId) => {
      const category = (await listCategories(database.client)).find((c) => c.id === id);
      if (!category) throw new Error(`no category ${id}`);
      return act(() => result.current.del.mutateAsync({ category }));
    },
    undo: (groupId: string) => act(() => result.current.undo.mutateAsync(groupId)),
    restore: (itemId: string) => act(() => result.current.restore.mutateAsync({ itemId })),
  };
}

type Screen = ReturnType<typeof screen>;

async function deleted(person: Screen, id: CategoryId) {
  const result = await person.press(id);
  if (result.kind !== 'deleted') throw new Error(`not deleted: ${id}`);
  return result.groupId;
}

describe.each([
  { what: 'Pets', id: PETS, name: 'Pets', base: [], there: ['cat-pets Pets'] },
  {
    what: 'Vet under Pets',
    id: VET,
    name: 'Vet',
    base: ['cat-pets Pets'],
    there: ['cat-pets Pets', 'cat-pets-vet Vet'],
  },
])('R32, plan §8: $what deleted and picked again', ({ id, name, base, there }) => {
  const refused = { kind: 'refused', check: { kind: 'name-taken', name } };

  async function deletedThenAdded() {
    const database = await openEmpty();
    const person = screen(database);
    if (id === VET) await person.add(PETS);
    await person.add(id);
    const group = await deleted(person, id);
    expect(await named(database)).toEqual(base);
    await person.add(id);
    return { database, person, group, copy: `${group}:${id}` };
  }

  it('is there once again, and the old copy stays in Recently Deleted', async () => {
    const { database, copy } = await deletedThenAdded();

    expect(await named(database)).toEqual(there);
    expect(await binIds(database)).toEqual([copy]);
  });

  it('refuses a Restore of the old copy because the name is taken, and changes nothing', async () => {
    const { database, person, copy } = await deletedThenAdded();
    const before = await stored(database);
    expect(await person.restore(copy)).toMatchObject(refused);
    expect(await stored(database)).toEqual(before);
  });

  it('does not let Undo of the old delete bring the copy back, and changes nothing', async () => {
    const { database, person, group } = await deletedThenAdded();
    const before = await stored(database);
    await expect(person.undo(group)).rejects.toBeDefined();
    expect(await stored(database)).toEqual(before);
  });

  it('can be deleted again, and then only one of the two copies can be restored', async () => {
    const { database, person, copy } = await deletedThenAdded();

    const second = `${await deleted(person, id)}:${id}`;
    expect(await named(database)).toEqual(base);
    expect(await binIds(database)).toEqual([copy, second].sort());

    expect(await person.restore(copy)).toMatchObject({ kind: 'restored' });
    expect(await named(database)).toEqual(there);
    const before = await stored(database);
    expect(await person.restore(second)).toMatchObject(refused);
    expect(await stored(database)).toEqual(before);
  });
});

describe('R32, plan §8: something deleted that names Pets still blocks its delete', () => {
  it.each<{ what: string; target: DeleteTarget }>([
    {
      what: 'a deleted Entry of $12.00',
      target: {
        type: 'entry',
        entry: testEntry({ id: 'e1' as EntryId, amount: 1200 as MinorUnits, categoryId: PETS }),
        categoryName: 'Pets',
      },
    },
    {
      what: 'a deleted Budget',
      target: {
        type: 'budget',
        budget: testBudget({ id: 'b1' as BudgetId }),
        limits: [
          {
            budgetId: 'b1' as BudgetId,
            categoryId: PETS,
            limitAmount: 1200 as MinorUnits,
            limitShare: null,
          },
        ],
        manualEntryIds: [],
        excludedEntryIds: [],
      },
    },
    {
      what: 'a deleted Loan',
      target: {
        type: 'loan',
        loan: testLoan({ id: 'l1' as LoanId, interestCategoryId: PETS }),
        entries: [],
      },
    },
  ])('keeps Pets, added again, because of $what', async ({ target }) => {
    const database = await openEmpty();
    const person = screen(database);
    await person.add(PETS);
    await deleted(person, PETS);
    await person.add(PETS);
    await writeBin(
      database,
      deleteBundleStatements(buildDeleteBundle([target], utcMillis(9000), 'used')),
    );

    expect(await person.press(PETS)).toMatchObject({
      kind: 'refused',
      refusal: 'in-use',
      usage: { deletedItems: 1 },
    });
    expect(await named(database)).toEqual(['cat-pets Pets']);
  });
});

describe('R32, plan §8 "Stamp": a Device whose clock is behind', () => {
  const add = async ({ client }: Database, id: CategoryId, at: number) =>
    (await planAddSuggestedCategories(client, pickOf(id), utcMillis(at))).statements;
  const remove = async (database: Database, id: CategoryId, at: number) => {
    const all = await listCategories(database.client);
    const category = all.find((c) => c.id === id);
    if (!category) throw new Error(`no category ${id}`);
    const titles = await listSavedTitles(database.client);
    const target = await getCategoryDeleteTarget(database.client, category, all, titles);
    await writeBin(database, deleteCategoryStatements(target, utcMillis(at), `g${String(at)}`));
  };
  const times = async ({ client }: Database, id: CategoryId) =>
    (
      await client.query<{ created_at: number; updated_at: number }>(
        `SELECT created_at, updated_at FROM categories WHERE id = '${id}'`,
      )
    )[0];

  it.each([
    { what: 'Pets', id: PETS },
    { what: 'Vet', id: VET },
  ])('keeps $what, added or restored, changed after its newest delete', async ({ id }) => {
    const database = await openEmpty();
    if (id === VET) await writeBin(database, await add(database, PETS, 1000));
    await writeBin(database, await add(database, id, 2000));
    await remove(database, id, 9000);
    await writeBin(database, await add(database, id, 5000));
    expect(await times(database, id)).toEqual({ created_at: 5000, updated_at: 9001 });

    await remove(database, id, 20000);
    const plan = await planRestoreItem(database.client, `g9000:${id}`, utcMillis(5000));
    await writeBin(database, plan.statements);

    expect((await times(database, id))?.updated_at).toBeGreaterThan(20000);
  });
});
